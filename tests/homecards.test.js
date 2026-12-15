// Home: a balance card per currency (slider on a wide screen, a swipeable deck on a phone), a sticky filter bar on Transactions, and a net worth that adds up.
const { chromium } = require('playwright');
const assert = require('assert');
const { start } = require('./serve');
const { openSettings, makeDrive, newDevice } = require('./harness');
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ✓', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

const seed = p => p.evaluate(() => {
  for (const [c, n, o] of [['INR', 'HDFC', 120000000], ['SAR', 'SNB', 2657822], ['USD', 'Chase', 154000]]) put('accounts', { id: 'a-' + c, name: n, currency: c, type: 'bank', opening: o, openingDate: '2026-01-01', createdAt: 1, updatedAt: 1 });
  for (let i = 0; i < 40; i++) put('entries', { id: 'e' + i, bookId: 'my-money', accountId: 'a-INR', type: i % 5 ? 'expense' : 'income', desc: 'Row ' + i, amount: 10000 + i * 111, paidBy: me().id, split: i % 5 ? { [me().id]: 10000 + i * 111 } : {}, method: 'equal', date: isoDay(Date.now() - i * 864e5 * 2), cat: '🧾', note: '', createdAt: Date.now() - i, updatedAt: 1 });
  location.hash = ''; route();
});

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [];
  const dev = async o => { const d = await newDevice(b, URL, makeDrive(), o); devs.push(d); await seed(d.p); await d.p.waitForSelector('.cardc'); return d; };

  console.log('A card for each currency');
  const L = (await dev({ width: 1400, height: 850 })).p;
  eq(await L.$$eval('.cardc', e => e.map(x => x.dataset.cur)), ['INR', 'SAR', 'USD'], 'one card per currency, the default currency first');
  eq(await L.evaluate(() => !!document.querySelector('.curswitch')), false, 'and Home no longer needs the currency switch');
  const xs = await L.$$eval('.cardc', e => e.map(x => Math.round(x.getBoundingClientRect().left)));
  ok(xs[0] < xs[1] && xs[1] < xs[2] && xs[2] < 1400, 'on a laptop three cards sit side by side');
  eq(await L.evaluate(() => getComputedStyle(document.querySelector('.card-nav')).display), 'none', 'and need no arrows');
  const M = (await dev({ width: 1000, height: 800 })).p;
  const mx = await M.$$eval('.cardc', e => e.map(x => Math.round(x.getBoundingClientRect().left)));
  ok(mx[1] > mx[0] && mx[2] > 1000 - 40, 'with less room two show and the third is a slide away');
  await M.click('[data-act=card-next]'); await M.waitForTimeout(700);
  ok(await M.evaluate(() => document.querySelector('.cards').scrollLeft > 100), 'the arrows slide the cards');
  const one = (await newDevice(b, URL, makeDrive(), { width: 1400 })); devs.push(one);
  await one.p.evaluate(() => { put('entries', { id: 'x', bookId: 'my-money', type: 'income', desc: 'Pay', amount: 100, paidBy: me().id, split: {}, date: isoDay(Date.now()), createdAt: 1 }); location.hash = ''; route(); });
  eq(await one.p.evaluate(() => [document.querySelectorAll('.cardc').length, !!document.querySelector('.card-nav')]), [1, false], 'with one currency there is a single card and nothing to slide');

  console.log('A deck on a phone');
  const P = (await dev({ width: 390, height: 844, ctx: { hasTouch: true } })).p;
  const top = () => P.evaluate(() => document.querySelector('.cardc[data-pos="0"]').dataset.cur);
  eq([await top(), await P.$$eval('.cardc', e => e.map(x => x.dataset.pos))], ['INR', ['0', '1', '2']], 'the cards are stacked, the first in front');
  const box = await P.locator('.cardc[data-pos="0"]').boundingBox();
  await P.mouse.move(box.x + 250, box.y + 80); await P.mouse.down(); await P.mouse.move(box.x + 40, box.y + 85, { steps: 8 }); await P.mouse.up(); await P.waitForTimeout(500);
  eq(await top(), 'SAR', 'swiping the top card away shows the next');
  eq(await P.$$eval('.card-dots button', e => e.map(x => x.classList.contains('on'))), [false, true, false], 'and the dots follow');
  await P.click('.card-dots button:nth-child(3)'); eq(await top(), 'USD', 'a dot brings its card to the front');
  const b2 = await P.locator('.cardc[data-pos="0"]').boundingBox();
  await P.mouse.move(b2.x + 40, b2.y + 80); await P.mouse.down(); await P.mouse.move(b2.x + 60, b2.y + 140, { steps: 5 }); await P.mouse.up(); await P.waitForTimeout(300);
  eq(await top(), 'USD', 'scrolling up and down does not turn the deck');

  console.log('Which card is on top');
  await openSettings(P, 'appearance'); await P.click('[data-act=set-cards]'); await P.waitForSelector('#cview');
  eq(await P.$$eval('#cview .ir b', e => e.map(x => x.textContent)), ['INR', 'SAR', 'USD'], 'Settings lists the cards in order');
  await P.click('#cview .ir:nth-child(3) .mv-up'); await P.click('#cview .ir:nth-child(2) .mv-up');
  eq(await P.$$eval('#cview .ir b', e => e.map(x => x.textContent)), ['USD', 'INR', 'SAR'], 'they can be moved up');
  eq(await P.evaluate(() => S.meta.cardOrder), ['USD', 'INR', 'SAR'], 'and the order is kept');
  await P.evaluate(() => { closeSheet(); location.hash = ''; route(); }); await P.waitForSelector('.cardc');
  eq(await top(), 'USD', 'so USD is on top of the deck now');
  await P.reload(); await P.waitForSelector('.cardc'); eq(await top(), 'USD', 'also after a reload');
  eq(await L.evaluate(() => { S.meta.cardOrder = ['SAR', 'GBP']; return cardOrder(); }), ['SAR', 'INR', 'USD'], 'an unknown currency in the saved order is ignored, new ones follow');

  console.log('Transactions keeps its filter in view');
  const T = (await dev({ width: 1400, height: 850 })).p;
  await T.evaluate(() => { location.hash = 'transactions'; route(); }); await T.waitForSelector('.txmain>.toolbar');
  const y0 = await T.evaluate(() => Math.round(document.querySelector('.txmain>.toolbar').getBoundingClientRect().top));
  await T.mouse.wheel(0, 1200); await T.waitForTimeout(300);
  const y1 = await T.evaluate(() => [Math.round(document.querySelector('.txmain>.toolbar').getBoundingClientRect().top), Math.round(scrollY)]);
  ok(y1[1] > 500 && y1[0] === 0 && y0 > 0, `the filter bar stays at the top while the history scrolls (${y0}px → ${y1[0]}px after scrolling ${y1[1]}px)`);
  await T.click('.txmain>.toolbar [data-act=filter]'); await T.waitForSelector('#flt'); ok(true, 'and Filter still opens from there'); await T.keyboard.press('Escape'); await T.evaluate(() => closeSheet());
  const PH = (await dev({ width: 390, height: 844 })).p;
  await PH.evaluate(() => { location.hash = 'transactions'; route(); }); await PH.waitForSelector('.txmain>.toolbar'); await PH.mouse.wheel(0, 1500); await PH.waitForTimeout(300);
  ok(await PH.evaluate(() => document.querySelector('.txmain>.toolbar').getBoundingClientRect().top <= 1), 'also on a phone');

  console.log('Net worth adds up');
  const I = (await dev({ width: 1100, height: 900 })).p;
  await I.evaluate(() => {
    put('people', { id: 'fam', name: 'Mother', group: 'family', createdAt: 1, updatedAt: 1 });
    put('accounts', { id: 'fd1', name: 'FD', currency: 'INR', type: 'deposit', opening: 50000000, openingDate: '2026-01-01', createdAt: 1, updatedAt: 1 });
    put('entries', { id: 'sent', bookId: 'my-money', accountId: 'a-INR', type: 'transfer', with: 'fam', dir: 'out', desc: 'To Mother', amount: 30000000, paidBy: me().id, split: {}, method: 'equal', date: isoDay(Date.now() - 864e5 * 40), createdAt: 5, updatedAt: 5 });
    S.ui.cur = 'INR'; location.hash = 'insights'; route();
  });
  await I.waitForSelector('#nw');
  const nw = await I.evaluate(() => { const D = insightsData(); return { sum: D.liquid + D.deposits + D.assets + D.held + D.owed - D.owe, net: D.netWorth, held: D.held, last: D.series[D.series.length - 1].v }; });
  ok(nw.sum === nw.net && nw.last === nw.net, `net worth is the sum of its parts, and the chart ends on it (${nw.net})`);
  eq(nw.held, 30000000, 'money sent to family is counted, on its own line');
  const text = await I.innerText('main');
  ok(/Held with friends and family/.test(text) && /3,00,000/.test(text), 'and the page shows it');
  ok(/What your net worth is made of/i.test(text) && /Bank & cash/.test(text) && /Deposits/.test(text), 'a breakdown lists every part');
  eq(await I.evaluate(() => insightsData().deposits), 50000000, 'deposits are shown apart from the money you can spend');

  eq(devs.flatMap(d => d.p.errors), [], 'no page errors');
  await b.close(); srv.close(); console.log(`\nPASS (${pass})`);
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
