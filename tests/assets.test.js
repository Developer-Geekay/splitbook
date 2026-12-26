// Assets: paying for them is spending, their worth counts in net worth, and market prices are fetched online and kept for offline.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { backup, restore, makeDrive, newDevice, signIn, layoutDetect, addIndicFonts } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

function seed() {
  const acc = (id, name, type, currency, opening) => put('accounts', { id, name, type, currency, opening, openingDate: '', createdAt: now() });
  acc('bank', 'My bank', 'bank', 'INR', 100000000); acc('riyal', 'Riyal bank', 'bank', 'SAR', 2000000);
  const M = me().id, e = (id, desc, amount, days) => put('entries', { id, bookId: 'my-money', accountId: 'bank', type: 'expense', desc, amount, paidBy: M, split: { [M]: amount }, method: 'equal', date: isoDay(Date.now() - days * 864e5), cat: '🧾', note: '', createdAt: now() });
  e('sip2', 'INVEST SIP', 350000, 3); e('sip1', 'INVEST SIP', 300000, 33); e('lunch', 'Lunch', 25000, 1);
  setViewCurrency('INR');
}
const books = () => { const r = costRows('INR'), d = insightsData(); return { n: live('entries').length, in: sumBy(r, x => x.inc), out: sumBy(r, x => x.cost), bank: accountBalances().bank, worth: d.netWorth, line: d.series[d.series.length - 1].v }; };
const asset = name => { const r = assetReport().find(x => x.name === name); return r && { value: r.value, in: r.bought, got: r.received, qty: r.qty, gain: r.gain, atCost: r.atCost, sold: r.sold, market: r.unit ? r.unit.market : null }; };

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [];
  const dev = async (drive = makeDrive(), o = {}) => { const d = await newDevice(b, URL, drive, o); devs.push(d); return d; };
  /* gold per troy ounce; 31.1034768 g of pure gold in one */
  const drive = makeDrive(); drive.prices = { gold: { INR: 311034.768, USD: 3110.34768 }, nav: { 148946: 25.5 }, search: [{ schemeCode: 148946, schemeName: 'Example Index Fund - Direct - Growth' }] };
  const { p, ctx } = await dev(drive);
  await p.evaluate(seed);
  const save = () => p.click('.overlay [data-x=save]'), close = () => p.click('.overlay [data-x=close]'), toast = () => p.innerText('#toast');
  const start0 = await p.evaluate(books);
  eq(drive.asked || [], [], 'with no assets nothing is fetched');

  console.log('Buying gold');
  await p.evaluate(() => { location.hash = 'assets'; }); await p.click('[data-act=add-asset]'); await p.click('.overlay [data-x=gold]');
  await save(); ok(/enter a name/i.test(await toast()), 'a name is needed');
  await p.fill('#g-name', 'Bracelet'); await save(); ok(/quantity/i.test(await toast()), 'and the grams');
  await p.fill('#g-qty', '10'); await save(); ok(/enter an amount/i.test(await toast()), 'and what was paid');
  await p.click('.overlay [data-x=acc][data-v=bank]'); await p.fill('#g-cost', '120000'); await save();
  await p.waitForSelector('#gview'); await p.waitForFunction(() => assetReport()[0].unit && assetReport()[0].unit.market);
  eq(await p.evaluate(asset, 'Bracelet'), { value: 9166667, in: 12000000, got: 0, qty: 10, gain: -2833333, atCost: false, sold: false, market: true }, '10 g of 22K at the market price: 22/24 of the pure price');
  eq(drive.asked, ['/price/XAU/INR'], 'only the currency is asked for, once');
  eq(await p.evaluate(books), { n: start0.n + 1, in: start0.in, out: start0.out + 12000000, bank: start0.bank - 12000000, worth: start0.worth - 2833333, line: start0.worth - 2833333 }, 'it is spending, and net worth counts what the gold is worth now');
  eq(await p.evaluate(() => { const e = live('entries').find(x => x.desc === 'Bought Bracelet'); return [e.type, e.accountId, e.asset.qty, owingLabel, assetOf(e).name].filter(x => typeof x !== 'function'); }), ['expense', 'bank', 10, 'Bracelet'], 'an ordinary expense linked to the asset');
  ok(/market price/.test(await p.innerText('#price')) && /duty/i.test(await p.innerText('#gview')), 'the source of the price is said, and that shops charge more'); await close();

  console.log('Offline, and a price of your own');
  await ctx.setOffline(true); await p.evaluate(() => render());
  eq((await p.evaluate(asset, 'Bracelet')).value, 9166667, 'offline the last market price still shows');
  await p.click('[data-act=open-asset]:has-text("Bracelet")'); await p.click('#gview [data-x=value]'); await p.fill('#g-v', '13000'); await save(); await p.waitForSelector('#gview');
  eq(await p.evaluate(asset, 'Bracelet').then(a => [a.value, a.market]), [13000000, false], 'a price typed offline is used');
  ok(/your price/.test(await p.innerText('#price')), 'and marked as yours');
  await ctx.setOffline(false); await p.evaluate(() => new Promise(r => setTimeout(r, 30))); await p.evaluate(() => refreshPrices(true));
  eq(await p.evaluate(asset, 'Bracelet').then(a => [a.value, a.market]), [9166667, true], 'back online the fresh market price shows again');
  await close(); await p.click('[data-act=open-asset]:has-text("Bracelet")'); await p.click('#gview [data-x=edit]'); await p.click('#g-live'); await save(); await p.waitForSelector('#gview');
  eq(await p.evaluate(asset, 'Bracelet').then(a => [a.value, a.market]), [13000000, false], 'with the market price switched off yours is kept');
  const asked = drive.asked.length; await p.evaluate(() => { localStorage.removeItem('sb.prices'); priceTried = {}; return refreshPrices(true); }); eq(drive.asked.length, asked, 'and nothing is fetched for it'); await close();

  console.log('Selling part, then the rest');
  const beforeSale = await p.evaluate(books);
  await p.click('[data-act=open-asset]:has-text("Bracelet")'); await p.click('#gview [data-x=sell]');
  await p.fill('#g-qty', '12'); await p.fill('#g-amount', '1000'); await save(); ok(/more than you hold/i.test(await toast()), 'no more than is held');
  await p.fill('#g-qty', '4'); await p.fill('#g-amount', '56000'); await save(); await p.waitForSelector('#gview');
  eq(await p.evaluate(asset, 'Bracelet').then(a => [a.qty, a.value, a.got, a.gain, a.sold]), [6, 7800000, 5600000, 1400000, false], 'part sold: the gain counts what came back and what is left');
  eq(await p.evaluate(books).then(x => [x.in - beforeSale.in, x.bank - beforeSale.bank]), [5600000, 5600000], 'the money is income');
  await p.click('#gview [data-x=sell]'); await p.fill('#g-qty', '6'); await p.fill('#g-amount', '80000'); await save(); await p.waitForSelector('#gview');
  eq(await p.evaluate(asset, 'Bracelet').then(a => [a.qty, a.value, a.sold, a.gain]), [0, 0, true, 1600000], 'selling everything closes it with the final gain');
  eq(await p.evaluate(books).then(x => [x.worth === x.line, x.worth - beforeSale.worth]), [true, 600000], 'net worth and its line follow');
  await p.click('#toast button'); eq(await p.evaluate(asset, 'Bracelet').then(a => [a.qty, a.sold]), [6, false], 'undo brings it back'); await close();

  console.log('Linking what is already recorded: a monthly investment');
  await p.click('[data-act=add-asset]'); await p.click('.overlay [data-x=fund]'); await p.fill('#i-q', 'ex'); await p.click('.overlay [data-x=find]'); ok(/three letters/i.test(await toast()), 'a search needs three letters');
  await p.fill('#i-q', 'example'); await p.click('.overlay [data-x=find]'); await p.click('[data-x=pick][data-v="148946"]');
  ok(/Example Index Fund - Direct - Growth/.test(await p.innerText('#gfund .loan')), 'choosing a fund shows its name');
  const beforeFund = await p.evaluate(books);
  await p.click('.overlay [data-x=acc][data-v=""]'); await p.fill('#i-units', '100'); await p.fill('#i-amt', '2000'); await save(); await p.waitForSelector('#gview');
  await p.evaluate(() => { const a = assetList().find(x => x.code === '148946'); put('assets', { ...a, name: 'Index fund' }); }); await p.evaluate(() => assetSheet(assetList().find(a => a.name === 'Index fund').id)); await p.waitForSelector('#gview');
  await p.waitForFunction(() => assetReport().find(r => r.name === 'Index fund').unit);
  eq(await p.evaluate(books).then(x => [x.n, x.out, x.bank]), [beforeFund.n, beforeFund.out, beforeFund.bank], 'added without an entry');
  eq(await p.evaluate(asset, 'Index fund').then(a => [a.value, a.in]), [255000, 200000], 'valued at the fund price');
  await p.click('#gview [data-x=link]'); await p.fill('#gq', 'sip'); eq(await p.locator('#gfound [data-x=tick]').count(), 2, 'search finds the recorded payments'); eq(await p.locator('#gfound [data-x=linkticked]').isDisabled(), true, 'nothing is linked until it is ticked'); await p.click('#gfound [data-x=tick][aria-pressed=false]'); await p.click('#gfound [data-x=tick][aria-pressed=false]'); await p.click('#gfound [data-x=linkticked]'); await p.waitForSelector('#gview');
  eq(await p.evaluate(asset, 'Index fund').then(a => [a.in, a.qty, a.value]), [850000, 100, 255000], 'they count as money put in; units are as typed');
  eq(await p.evaluate(books).then(x => [x.n, x.out, x.bank]), [beforeFund.n, beforeFund.out, beforeFund.bank], 'and nothing is counted twice');
  await p.click('#gmoves [data-x=mv][data-v=sip1]'); await p.fill('#g-qty', '12.3456'); await save(); await p.waitForSelector('#gview');
  eq(await p.evaluate(asset, 'Index fund').then(a => a.qty), 112.3456, 'units can be noted on each payment'); await close();
  await p.evaluate(() => { location.hash = 'transactions'; }); await p.waitForSelector('.tx');
  ok(/Assets · Mutual funds · My bank/.test(await p.innerText('.tx:has-text("INVEST SIP") >> nth=0')), 'transactions show the group and account');
  eq(await p.evaluate(() => { const g = monthBreakdown(S.doc.entries.sip2.date.slice(0, 7), 'INR').exp.find(x => x.name === 'Assets'); return g.rows.map(r => r.name).includes('Index fund'); }), true, 'and so does the month by month view');
  eq(await p.evaluate(() => [insightsData().dups.length, insightsData().outliers.length, transferSuggestions().length]), [0, 0, 0], 'they raise no warnings or transfer suggestions');

  console.log('Valued by hand: PF');
  await p.evaluate(() => { location.hash = 'assets'; }); await p.click('[data-act=add-asset]'); await p.click('.overlay [data-x=pf]'); await p.click('.overlay [data-x=other]'); await p.fill('#g-name', 'Provident fund'); await p.click('.overlay [data-x=acc][data-v=""]'); await p.fill('#g-cost', '500000'); await p.fill('#g-value', '560000'); await save(); await p.waitForSelector('#gview');
  eq(await p.evaluate(asset, 'Provident fund').then(a => [a.value, a.gain, a.atCost]), [56000000, 6000000, false], 'the typed value, and the gain over what was put in');
  await p.waitForTimeout(5); await p.click('#gview [data-x=buy]'); await p.fill('#g-amount', '5000'); await p.click('.overlay [data-x=acc][data-v=""]'); await save(); await p.waitForSelector('#gview');
  eq(await p.evaluate(asset, 'Provident fund').then(a => a.in), 50500000, 'a salary contribution is added without an entry');
  await p.click('#gview [data-x=value]'); await p.fill('#g-v', '600000'); await save(); await p.waitForSelector('#gview'); eq((await p.evaluate(asset, 'Provident fund')).value, 60000000, 'and the value updated');
  await p.waitForTimeout(5); await p.click('#gview [data-x=buy]'); await p.fill('#g-amount', '1000'); await p.click('.overlay [data-x=acc][data-v=bank]'); await save(); await p.waitForSelector('#gview'); eq((await p.evaluate(asset, 'Provident fund')).value, 60100000, 'money paid in after that adds to the value'); await close();

  console.log('Another currency');
  await p.click('[data-act=add-asset]'); await p.click('.overlay [data-x=gold]'); await p.fill('#g-name', 'Ring'); await p.click('#g-karats [data-v="24"]'); await p.click('.overlay [data-x=acc][data-v=""]'); await p.click('.overlay [data-x=cur]'); await p.fill('#cq', 'SAR'); await p.press('#cq', 'Enter');
  await p.fill('#g-qty', '20'); await p.fill('#g-cost', '8000'); await save(); await p.waitForFunction(() => { const r = assetReport().find(x => x.name === 'Ring'); return r && r.unit; });
  eq(await p.evaluate(asset, 'Ring').then(a => a.value), 750000, 'riyals follow the dollar peg: 20 g at 3.75 a dollar'); ok(drive.asked.includes('/price/XAU'), 'asked in dollars'); await close();
  await p.evaluate(() => { location.hash = 'accounts'; }); await p.waitForSelector('[data-act=add-account]'); ok(await p.evaluate(() => { const o = insightsData().others.SAR; return !!o && o.cash > 0; }), 'Insights counts assets in each currency');
  eq(await p.evaluate(() => { const d = insightsData(); return [d.assets === assetsValue('INR'), d.netWorth === balanceOf('INR') + assetsValue('INR'), d.series[d.series.length - 1].v === d.netWorth]; }), [true, true, true], 'Insights agrees, line included');

  console.log('Deleting, backup, sync and bad data');
  const kept = await p.evaluate(books);
  await p.evaluate(() => { location.hash = 'assets'; }); await p.click('[data-act=open-asset]:has-text("Index fund")'); await p.click('#gview [data-x=del]'); ok(/stay in your income and spending/i.test(await p.innerText('.dlg')), 'deleting says what stays'); await p.click('.dlg [data-x=ok]');
  eq(await p.evaluate(books).then(x => [x.n, x.out]), [kept.n, kept.out], 'its payments remain');
  await p.click('#toast button'); eq(await p.evaluate(asset, 'Index fund').then(a => a.in), 850000, 'undo restores it');
  await signIn(p); await backup(p);
  const other = (await dev(drive)).p; await signIn(other); await restore(other); await other.waitForFunction(() => assetList().length === 4); await other.evaluate(() => refreshPrices(true));
  const snap = () => assetReport().map(r => [r.name, r.value, r.bought, r.qty]).sort();
  eq(await other.evaluate(snap), await p.evaluate(snap), 'a second device sees the same assets and values');
  eq(await p.evaluate(() => JSON.stringify(sanitizeDoc(JSON.parse(JSON.stringify(S.doc))).assets) === JSON.stringify(S.doc.assets)), true, 'a backup keeps every detail');
  eq(await p.evaluate(() => { const c = cleanRecord('assets', 'x', { name: 3, group: '<b>', qty: -1, karat: 9, code: '1;drop', price: 'x', live: 'yes', boughtOn: 'once' }), e = (asset, type = 'expense') => cleanRecord('entries', 'y', { bookId: 'my-money', type, amount: 1, asset }).asset || null;
    return [c.name, c.group, c.qty, c.karat, c.code, c.price, c.live, c.boughtOn, e({ id: '<x>' }), e({ id: 'a' }, 'transfer'), e({ id: 'a', qty: -2, value: 5 })]; }), ['?', 'others', 0, 24, '', 0, false, '', null, null, { id: 'a', value: 5 }], 'bad records from outside are repaired');
  const bad = makeDrive(); bad.prices = { gold: {}, nav: {} }; const q = (await dev(bad)).p; await q.evaluate(seed);
  await q.evaluate(() => { put('assets', { id: 'g', name: 'Coin', group: 'gold', currency: 'INR', qty: 1, karat: 24, cost: 100000, live: true, price: 0, priceAt: 0, value: 0, valueAt: 0, code: '', boughtOn: '', soldOn: '', note: '', createdAt: now() }); location.hash = 'assets'; });
  await q.waitForTimeout(300); eq(await q.evaluate(asset, 'Coin').then(a => [a.value, a.atCost]), [100000, true], 'when no price can be had it stays at cost'); ok(/At cost/.test(await q.innerText('main')), 'and says so');
  await q.waitForTimeout(200); eq(bad.asked.length, 1, 'a failed fetch is not hammered');

  console.log('Narrow phones');
  const nd = makeDrive(); nd.prices = { gold: { INR: 99999999 }, nav: {}, search: [{ schemeCode: 1, schemeName: 'A very long mutual fund scheme name - Direct Plan - Growth Option - Series Two' }] };
  const n = (await dev(nd, { width: 320 })).p; await addIndicFonts(n); await n.evaluate(seed);
  await n.evaluate(() => { const add = (id, o) => put('assets', { id, name: 'Inherited family jewellery and coins kept in the bank locker', group: 'gold', currency: 'INR', qty: 12345.6789, karat: 22, cost: 1234567800, live: true, price: 0, priceAt: 0, value: 0, valueAt: 0, code: '', boughtOn: '2020-01-01', soldOn: '', note: '', createdAt: now(), ...o });
    add('g'); add('l', { group: 'land', live: false, value: 98765432100, valueAt: 1 }); add('s', { soldOn: '2026-01-01' }); put('entries', { ...S.doc.entries.sip1, asset: { id: 'g', qty: 3 } }); });
  const badL = [];
  for (const lang of ['en']) {
    await n.evaluate(l => setLang(l), lang);
    for (const hash of ['accounts', 'insights']) { await n.evaluate(h => { location.hash = h; route(); }, hash); await n.evaluate(() => document.fonts.ready); await n.waitForTimeout(80); if (await n.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) badL.push(`${lang}/${hash} scrolls sideways`); }
    const check = async name => { await n.waitForTimeout(40); const r = await n.evaluate(layoutDetect); if (r.length) badL.push(`${lang}/${name}: ${r.join('; ')}`); };
    for (const id of ['g', 'l', 's']) { await n.evaluate(id => assetSheet(id), id); await check('view ' + id); await n.evaluate(() => closeSheet()); }
    await n.evaluate(() => assetMove('g', 'sell')); await check('sell'); await n.evaluate(() => { closeSheet(); assetPrice('g'); }); await check('price'); await n.evaluate(() => { closeSheet(); assetLink('g'); }); await check('link');
    await n.evaluate(() => { closeSheet(); assetForm(); }); await check('add'); await n.evaluate(() => { closeSheet(); fundForm(); }); await n.fill('#i-q', 'long'); await n.click('.overlay [data-x=find]'); await n.waitForSelector('[data-x=pick]'); await check('add fund'); await n.evaluate(() => { closeSheet(); assetForm('l'); }); await check('edit'); await n.evaluate(() => closeSheet());
  }
  ok(!badL.length, '320px: screens and forms fit' + badL.map(x => '\n      ' + x).join(''));

  ok(devs.every(d => d.p.errors.length === 0), 'no JS errors ' + devs.flatMap(d => d.p.errors).join(' | '));
  ok(devs.every(d => d.p.dialogs.length === 0), 'no native dialogs');
  await b.close(); srv.close();
  console.log(failures.length ? `\nFAIL: ${failures.length} check(s) failed, ${pass} passed` : `\nASSETS PASS (${pass} checks)`);
  process.exitCode = failures.length ? 1 : 0;
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
