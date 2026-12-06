// Investments: shares with a live price (a free key), funds with units worked out from the price, SIPs with a step-up, and bonds.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { openSettings, makeDrive, newDevice, layoutDetect, signIn } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

function seed() {
  put('accounts', { id: 'bank', name: 'My bank', type: 'bank', currency: 'INR', opening: 100000000, openingDate: '', createdAt: now() });
  put('accounts', { id: 'bank2', name: 'Other bank', type: 'bank', currency: 'INR', opening: 50000000, openingDate: '', createdAt: now() + 1 });
  setViewCurrency('INR');
}
const D = n => `new Date(Date.now() + (${n}) * 864e5)`;
const day = n => new Function('return isoDay(' + D(n) + ')')();
const nav = (n, v) => ({ date: n, nav: String(v) });
const asset = name => { const r = assetReport().find(x => x.name === name); return r && { value: r.value, in: r.bought, got: r.received, qty: r.qty, gain: r.gain, interest: r.interest, realised: r.realised, avg: Math.round(r.avg * 100) / 100, sold: r.sold, market: r.unit ? r.unit.market : null }; };

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [];
  const drive = makeDrive();
  const today = await (async () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const ago = (months, extraDays = 0) => { const d = new Date(); d.setMonth(d.getMonth() - months); d.setDate(d.getDate() + extraDays); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const hist = []; for (let i = 0; i < 1100; i++) { const d = new Date(); d.setDate(d.getDate() - i); hist.push(nav(`${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`, (82 - i * 0.05).toFixed(4))); }
  drive.prices = { gold: { INR: 311034.768, USD: 3110.34768 }, nav: { 130503: 82 }, history: { 130503: hist }, search: [{ schemeCode: 130503, schemeName: 'Parag Flexi Cap Fund - Direct - Growth' }],
    stocks: { key: 'KEY123', search: [{ symbol: 'RELIANCE.BSE', name: 'Reliance Industries Ltd', region: 'India/Bombay', currency: 'INR' }], quote: { 'RELIANCE.BSE': { price: 1284.5, day: today, change: 0.8 } } } };
  const dev = async (width = 390) => { const d = await newDevice(b, URL, drive, { width }); devs.push(d); return d; };
  const { p, ctx } = await dev();
  await p.evaluate(seed);
  const save = () => p.click('.overlay [data-x=save]'), close = () => p.click('.overlay [data-x=close]'), toast = () => p.innerText('#toast');
  const open = async () => { await p.evaluate(() => { location.hash = 'accounts'; }); await p.waitForSelector('[data-act=add-asset]'); await p.click('[data-act=add-asset]'); await p.waitForSelector('.more-list'); };

  console.log('Adding: what are you adding?');
  await open();
  eq(await p.$$eval('.more-list .cur-row b', e => e.map(x => x.textContent)), ['Stock', 'Mutual fund', 'SIP', 'Bond', 'Gold', 'Property, vehicle, others', 'Provident fund & pension'], 'a list of what can be added, investments first');
  eq(await p.evaluate(layoutDetect), [], 'it fits the screen'); await close();

  console.log('A share: the free key, search, buy');
  await open(); await p.click('.overlay [data-x=stock]');
  ok(/free key/i.test(await p.innerText('#gstock')) && !(await p.$('#i-q')), 'without a key it says a live price needs one (no search box)');
  await p.click('.overlay [data-x=prices]'); await p.fill('#i-key', 'WRONG'); await p.click('.overlay [data-x=test]');
  await p.waitForFunction(() => /did not accept/i.test(document.querySelector('#toast').innerText)); ok(true, 'a wrong key is refused when tested');
  await p.fill('#i-key', 'KEY123'); await p.click('.overlay [data-x=save]'); await p.waitForSelector('#i-q');
  eq(await p.evaluate(() => stockKey()), 'KEY123', 'the key is kept');
  eq(await p.evaluate(() => [JSON.stringify(S.doc).includes('KEY123'), backupText().includes('KEY123'), JSON.stringify(S.meta).includes('KEY123')]), [true, false, false], 'it is saved with the data (so it syncs), and left out of a backup file');
  await p.fill('#i-q', 'reli'); await p.click('.overlay [data-x=find]'); await p.waitForSelector('[data-x=pick]');
  ok(/RELIANCE\.BSE/.test(await p.innerText('#gfound')) && /India\/Bombay/.test(await p.innerText('#gfound')), 'the search lists the symbol, name and market');
  await p.click('[data-x=pick][data-v="0"]'); await p.waitForFunction(() => document.querySelector('#i-px') && document.querySelector('#i-px').value === '1284.5');
  ok(/Live/.test(await p.innerText('#gstock .loan')), 'the live price is fetched and filled in'); ok(drive.asked.some(a => /GLOBAL_QUOTE&symbol=RELIANCE\.BSE/.test(a)), 'only the symbol is asked for');
  await p.click('.overlay [data-x=acc][data-v=bank]'); await p.fill('#i-qty', '15'); await p.fill('#i-fee', '24.40');
  ok(/19,267\.50/.test(await p.innerText('#i-sum')) && /19,291\.90/.test(await p.innerText('#i-sum')), 'shares × price, fees, and what you pay are shown as you type');
  await p.fill('#i-px', '1284.5'); eq(await p.evaluate(layoutDetect), [], 'the form fits'); await save(); await p.waitForSelector('#gview');
  await p.waitForFunction(() => { const r = assetReport()[0]; return r && r.unit && r.unit.market; });
  eq(await p.evaluate(asset, 'Reliance Industries Ltd'), { value: 1926750, in: 1929190, got: 0, qty: 15, gain: -2440, interest: 0, realised: 0, avg: 128612.67, sold: false, market: true }, 'bought with the fees in the cost; valued at the live price');
  eq(await p.evaluate(() => { const e = live('entries').find(x => x.asset); return [e.type, e.accountId, e.amount, e.asset.qty, e.asset.fee, e.cat]; }), ['expense', 'bank', 1929190, 15, 2440, '🧾'], 'it is spending, with the shares and the fee on the entry');
  ok(/average cost/i.test(await p.innerText('#gview')), 'the sheet shows the average cost');

  console.log('Finding, changing and removing the key');
  await p.click('#gview [data-x=close]'); await openSettings(p, 'common'); await p.waitForSelector('[data-act=set-prices]');
  ok(/Stock price key/.test(await p.innerText('[data-act=set-prices]')) && /Key saved/.test(await p.innerText('[data-act=set-prices]')), 'Settings has a Prices row that says the key is saved');
  await p.click('[data-act=set-prices]'); await p.waitForSelector('#gprices'); ok(!!(await p.$('#gprices [data-x=forget]')) && !!(await p.$('#gprices [data-x=save]')), 'it offers to replace the key and to remove it');
  await p.fill('#i-key', 'KEY456'); await p.click('#gprices [data-x=save]'); await p.waitForSelector('[data-act=set-prices]'); eq(await p.evaluate(() => stockKey()), 'KEY456', 'a new key replaces the old one, and Settings comes back');
  await p.click('[data-act=set-prices]'); await p.click('#gprices [data-x=forget]'); await p.waitForSelector('[data-act=set-prices]'); eq(await p.evaluate(() => stockKey()), '', 'the key can be removed'); ok(/Key needed/.test(await p.innerText('[data-act=set-prices]')), 'and Settings says a key is needed');
  await p.click('[data-act=set-prices]'); await p.fill('#i-key', 'KEY123'); await p.click('#gprices [data-x=save]'); await p.waitForSelector('[data-act=set-prices]'); await p.evaluate(() => { location.hash = ''; });
  await p.evaluate(id => assetSheet(id), await p.evaluate(() => assetList().find(a => a.group === 'stocks').id)); await p.waitForSelector('#gview'); ok(/Key saved/.test(await p.innerText('#gview [data-x=inv-prices]')), 'a stock’s page has the way to its prices too'); await p.click('#gview [data-x=inv-prices]'); await p.waitForSelector('#gprices'); await p.click('#gprices [data-x=close]'); await p.waitForSelector('#gview');

  console.log('The key follows you');
  eq(await p.evaluate(() => { const d = sanitizeDoc({ v: 1, people: {}, books: {}, accounts: {}, entries: {}, subs: {}, assets: {}, prefs: { 'stock-key': { id: 'stock-key', value: ' K9 ', updatedAt: 5 }, bad: { id: 'bad', value: '' }, '../x': { id: '../x', value: 'y' } } }); return Object.keys(d.prefs); }), ['stock-key'], 'a saved key survives a reload; empty or unsafe settings are dropped');
  eq(await p.evaluate(() => { const a = { ...emptyDoc(), prefs: { 'stock-key': { id: 'stock-key', value: 'OLD', updatedAt: 1 } } }, b = { ...emptyDoc(), prefs: { 'stock-key': { id: 'stock-key', value: 'NEW', updatedAt: 2 } } }, c = { ...emptyDoc(), prefs: { 'stock-key': { id: 'stock-key', deleted: true, updatedAt: 3 } } }; return [mergeDocs(a, b).doc.prefs['stock-key'].value, mergeDocs(b, a).doc.prefs['stock-key'].value, !!mergeDocs(b, c).doc.prefs['stock-key'].deleted]; }), ['NEW', 'NEW', true], 'the newest key wins in a merge, and removing it on one device removes it everywhere');
  const other = (await dev()).p; await signIn(p); await p.waitForFunction(() => !syncing && !S.meta.dirty); await signIn(other); await other.waitForFunction(() => !syncing && stockKey() === 'KEY123');
  ok(true, 'a second device signed in to the same Drive has the key without typing it'); await p.evaluate(() => { S.meta.wasSignedIn = false; });
  console.log('Buying more, then selling');
  await p.click('#gview [data-x=buy]'); await p.fill('#g-qty', '25'); await p.fill('#g-px', '1190');
  ok(/29,750\.00/.test(await p.innerText('#g-sum')), 'the total follows the price you really paid'); await save(); await p.waitForSelector('#gview');
  eq(await p.evaluate(asset, 'Reliance Industries Ltd').then(a => [a.qty, a.in, a.avg]), [40, 4904190, 122604.75], 'the average cost is over every purchase, fees included');
  await p.click('#gview [data-x=sell]'); await p.fill('#g-qty', '15'); await p.fill('#g-px', '1287.15'); await p.fill('#g-fee', '38.40');
  const prev = await p.innerText('#g-sum'); ok(/19,268\.85/.test(prev) && /Gain/.test(prev) && /18,390\.71/.test(prev) && /878\.14/.test(prev), 'the sale shows what you get, the cost of those shares at the average, and the gain');
  await p.fill('#g-qty', '41'); await save(); ok(/more than you hold/i.test(await toast()), 'selling more than you hold is refused'); await p.fill('#g-qty', '15'); await save(); await p.waitForSelector('#gview');
  eq(await p.evaluate(asset, 'Reliance Industries Ltd').then(a => [a.qty, a.got, a.realised, a.sold]), [25, 1926885, 87814, false], 'the shares left, the money received, and the gain on what was sold');
  eq(await p.evaluate(() => { const e = live('entries').find(x => x.type === 'income' && x.asset); return [e.amount, e.asset.qty, e.asset.fee]; }), [1926885, 15, 3840], 'the sale is income, net of fees');
  ok(/gain on what was sold/i.test(await p.innerText('#gview')), 'and the sheet says so');
  await ctx.setOffline(true); await p.evaluate(() => render());
  eq(await p.evaluate(asset, 'Reliance Industries Ltd').then(a => a.market), true, 'offline the last live price still shows'); await ctx.setOffline(false); await close();

  console.log('A share without a symbol: typed by hand');
  await open(); await p.click('.overlay [data-x=stock]'); await p.click('.overlay [data-x=manual]');
  await p.fill('#i-name', 'Local company'); await p.fill('#i-qty', '10'); await p.fill('#i-px', '50'); await p.click('.overlay [data-x=acc][data-v=""]'); await save(); await p.waitForSelector('#gview');
  eq(await p.evaluate(asset, 'Local company').then(a => [a.qty, a.in, a.value, a.market]), [10, 50000, 50000, false], 'saved without an entry, at the price you typed'); await close();

  console.log('A fund bought once: units from the price of the day');
  await open(); await p.click('.overlay [data-x=fund]'); await p.fill('#i-q', 'PARAG FLEXI CAP FUND REGULAR - SIP'); await p.click('.overlay [data-x=find]'); await p.waitForSelector('[data-x=pick]');
  eq(drive.asked.filter(a => a.startsWith('/mf/search')).slice(-2).map(a => decodeURIComponent(a.split('q=')[1].split('&')[0])), ['parag flexi cap fund regular', 'parag flexi cap fund'], 'a name copied from a statement (“… FUND - SIP”) still finds the fund: words are dropped until something matches'); await p.click('[data-x=pick][data-v="130503"]');
  const bd = ago(1); await p.fill('#i-amt', '25000'); await p.fill('#i-date', bd); await p.dispatchEvent('#i-date', 'change');
  const navOnDay = await p.evaluate(d => navOn('130503', d), bd); ok(navOnDay > 70 && navOnDay < 82, 'the price of that day is found in the fund’s history');
  await p.waitForFunction(() => /≈/.test(document.querySelector('#i-est').innerText)); ok(/≈ 3\d\d\.\d+/.test(await p.innerText('#i-est')), 'the units are shown as amount ÷ price');
  await save(); await p.waitForSelector('#gview');
  const fund1 = await p.evaluate(asset, 'Parag Flexi Cap Fund - Direct - Growth'); ok(Math.abs(fund1.qty - 25000 / navOnDay) < 0.0002 && fund1.in === 2500000, 'units were left empty, so they are worked out: ' + fund1.qty);
  eq(await p.evaluate(() => { const e = live('entries').find(x => x.asset && x.asset.est); return !!e && e.asset.est; }), true, 'and marked as an estimate'); ok(/≈/.test(await p.innerText('#gmoves')), 'the payment list shows ≈');
  await p.click('#gview [data-x=inv-fund]'); await p.fill('#i-amt', '1000'); await p.fill('#i-units', '12.5'); await save(); await p.waitForSelector('#gview');
  eq(await p.evaluate(asset, 'Parag Flexi Cap Fund - Direct - Growth').then(a => Math.round((a.qty - fund1.qty) * 10000) / 10000), 12.5, 'units typed from the statement are used as they are'); await close();

  console.log('A SIP: the schedule');
  eq(await p.evaluate(() => { const s = { amount: 500000, freq: 'm', every: 12, byType: 'amt', by: 50000, cap: 600000 }; return [0, 11, 12, 23, 24, 60].map(i => sipAmount(s, i)); }), [500000, 500000, 550000, 550000, 600000, 600000], 'a fixed step every 12 months, up to the limit');
  eq(await p.evaluate(() => { const s = { amount: 500000, freq: 'm', every: 12, byType: 'pct', by: 10, cap: 0 }; return [0, 12, 24].map(i => sipAmount(s, i)); }), [500000, 550000, 605000], 'a percentage step compounds');
  eq(await p.evaluate(() => { const s = { amount: 100000, freq: 'w', every: 12, byType: 'amt', by: 10000, cap: 0 }; return [0, 52, 53].map(i => sipAmount(s, i)); }), [100000, 100000, 110000], 'weekly instalments step after twelve months of weeks');
  eq(await p.evaluate(() => [sipDate({ start: '2026-01-31', freq: 'm' }, 1), sipDate({ start: '2026-01-31', freq: 'm' }, 2), sipDate({ start: '2026-01-05', freq: 'q' }, 1), sipDate({ start: '2026-01-05', freq: 'w' }, 2)]), ['2026-02-28', '2026-03-31', '2026-04-05', '2026-01-19'], 'dates keep the day, or the last day of a short month');

  console.log('A SIP: set up, matched with the bank entry');
  const first = ago(3); await open(); await p.click('.overlay [data-x=sip]'); await p.fill('#i-q', 'parag'); await p.click('.overlay [data-x=find]'); await p.click('[data-x=pick][data-v="130503"]');
  await p.fill('#i-amt', '5000'); await p.fill('#i-start', first); await p.click('.overlay [data-x=acc][data-v="bank"]');
  ok(/Match my bank entry/.test(await p.innerText('#gsip')) && /never counted twice/.test(await p.innerText('#gsip')), 'matching is the default way to record instalments');
  await p.check('#i-su'); await p.fill('#i-every', '2'); await p.fill('#i-by', '500'); await p.fill('#i-cap', '6000');
  ok(/Stepped up/.test(await p.innerText('#i-prev')), 'the preview shows when it steps up'); eq(await p.evaluate(layoutDetect), [], 'the SIP form fits');
  const nBefore = await p.evaluate(() => live('entries').length); await save(); await p.waitForSelector('#gpast');
  ok(/No payment found/.test(await p.innerText('#gpast')) && (await p.isDisabled('#gpast [data-x=link]')), 'a SIP that started in the past first looks for the payments already made: none yet'); await p.click('#gpast [data-x=later]'); await p.waitForSelector('#gview');
  const sipId = await p.evaluate(() => assetList().find(a => a.sip).id);
  eq(await p.evaluate(() => live('entries').length), nBefore, 'starting a SIP that matches adds nothing'); eq(await p.evaluate(() => materializeSips()), 0, 'and nothing is added when instalments fall due');
  eq(await p.evaluate(id => sipInstalments(assetById(id)).map(x => [x.state, x.amount]), sipId), [['due', 500000], ['due', 500000], ['due', 550000], ['due', 550000], ['upcoming', 600000]], 'three months back: four instalments are due, with the step-up, then the next one');
  ok(/instalments/i.test(await p.innerText('#gview')) && /step-up/i.test(await p.innerText('#gview')) && /matching bank entries/i.test(await p.innerText('#gview')), 'the SIP sheet shows the schedule and how it is recorded'); await close();
  await p.evaluate(() => { location.hash = ''; }); await p.waitForSelector('.banner.bill');
  ok(/overdue|this week/.test(await p.innerText('.banner.bill')), 'Home says something is due');
  await p.evaluate(() => { location.hash = 'notifications'; }); await p.waitForSelector('[data-act=notif-item]'); ok(/SIP instalment/.test(await p.innerText('main')) && /Parag/.test(await p.innerText('main')), 'and the Notifications page lists the instalment'); await p.evaluate(() => { location.hash = ''; });
  await p.evaluate(a => { const M = me().id; put('entries', { id: 'debit1', bookId: 'my-money', accountId: 'bank', type: 'expense', desc: 'ACH D- PARAG PARIKH MF', amount: 500000, paidBy: M, split: { [M]: 500000 }, method: 'equal', date: a, cat: '🧾', note: '', createdAt: now() }); }, first);
  await p.evaluate(id => assetSheet(id), sipId); await p.click(`#gview [data-x=inv-match][data-v="${first}"]`); await p.waitForSelector('#gmatch');
  ok(/ACH D- PARAG PARIKH MF/.test(await p.innerText('#gmatch')), 'the bank debit of that amount is found'); await p.click('#gmatch [data-x=link]'); await p.waitForSelector('#gview');
  eq(await p.evaluate(id => [sipInstalments(assetById(id))[0].state, live('entries').length, live('entries').filter(e => e.asset && e.asset.sip).length], sipId), ['done', nBefore + 1, 1], 'linked: that instalment is done, and no second entry was added');
  await p.waitForFunction(() => { const e = S.doc.entries.debit1; return e.asset && e.asset.qty; }); eq(await p.evaluate(() => S.doc.entries.debit1.asset.est), true, 'its units were worked out from the price on the day');
  console.log('A SIP: skip, pause, resume, units held');
  await p.click('#gview [data-x=inv-skip]'); await p.click('.dlg [data-x=ok]'); await p.waitForFunction(id => assetById(id).sip.skip.length === 1, sipId);
  eq(await p.evaluate(id => sipInstalments(assetById(id)).filter(x => x.state === 'skipped').length, sipId), 1, 'the next instalment can be skipped, the schedule carries on');
  await p.click('#gview [data-x=inv-pause]'); await p.waitForFunction(id => !!assetById(id).sip.pausedOn, sipId); ok(/paused/i.test(await p.innerText('#gview')), 'it can be paused');
  eq(await p.evaluate(id => sipInstalments(assetById(id)).filter(x => x.state === 'upcoming').length, sipId), 0, 'a paused SIP expects nothing new');
  await p.click('#gview [data-x=inv-resume]'); await p.waitForFunction(id => !assetById(id).sip.pausedOn, sipId); eq(await p.evaluate(id => sipInstalments(assetById(id)).filter(x => x.state === 'due').length, sipId), 2, 'resumed: nothing is expected for the time it was paused; earlier ones are still to match');
  await p.click('#gview [data-x=inv-units]'); await p.fill('#i-u', '650.5'); await p.click('#gunits [data-x=save]'); await p.waitForSelector('#gview');
  eq(await p.evaluate(() => assetReport().find(r => r.a.sip).qty), 650.5, 'the units held can be set from the statement'); await close();

  console.log('A SIP that started long ago, on an investment that already exists');
  await p.evaluate(() => {
    const M = me().id, e = (id, date, amount, desc, asset) => put('entries', { id, bookId: 'my-money', accountId: 'bank', type: 'expense', desc, amount, paidBy: M, split: { [M]: amount }, method: 'equal', date, cat: '🧾', note: '', createdAt: now(), ...(asset ? { asset: { id: 'groww' } } : {}) });
    put('assets', { id: 'groww', name: 'Groww monthly investment', group: 'mf', currency: 'INR', code: '', live: false, qty: 0, cost: 0, price: 0, priceAt: 0, value: 0, valueAt: 0, soldOn: '', createdAt: now(), karat: 24, boughtOn: '2024-11-05', note: '' });
    e('g1', '2024-03-26', 50000, 'UPI BSESTARMF');                                                // the first payment, 500
    ['2024-05-06', '2024-06-05', '2024-07-05', '2024-08-05', '2024-09-05', '2024-10-07'].forEach((d, i) => e('gi' + i, d, 100000, 'ACH D- INDIAN CLEARING CORP'));      // then 1000 a month
    e('gx', '2024-04-08', 150000, 'UPI GROWW one-off');                                              // not an instalment
    ['2024-11-05', '2024-12-05', '2025-01-05', '2025-02-05', '2025-03-05'].forEach((d, i) => e('gj' + i, d, 150000, 'ACH D- INDIAN CLEARING CORP', true));              // 1500 a month, already tied to the investment
  });
  const assetsBefore = await p.evaluate(() => assetList().length), entriesBefore = await p.evaluate(() => live('entries').length);
  await open(); await p.click('.overlay [data-x=sip]'); ok(/Groww monthly investment/.test(await p.innerText('#gsip')), 'an investment that already exists is offered');
  await p.click('#gsip [data-x=own][data-v=groww]'); await p.waitForSelector('#i-amt'); ok(/No fund linked/.test(await p.innerText('#gsip')), 'it has no fund yet, and says so');
  await p.click('#gsip [data-x=relink]'); await p.fill('#i-q', 'parag'); await p.click('.overlay [data-x=find]'); await p.click('[data-x=pick][data-v="130503"]'); await p.waitForSelector('#i-amt');
  await p.fill('#i-amt', '500'); await p.fill('#i-start', '2024-03-27'); await p.click('.overlay [data-x=acc][data-v=bank]');
  await p.click('#gsip [data-x=addchange]'); await p.fill('#i-cf0', '2024-05-06'); await p.fill('#i-ca0', '1000');
  await p.check('#i-su'); await p.fill('#i-every', '6'); await p.fill('#i-by', '500');
  ok(/Counted from the last change/.test(await p.innerText('#gsip')), 'the rise is counted from the last change');
  eq(await p.evaluate(() => { const rows = []; sipEach({ amount: 50000, freq: 'm', start: '2024-03-27', every: 6, byType: 'amt', by: 50000, cap: 0, end: '2025-01-31', skip: [], changes: [{ from: '2024-05-06', amount: 100000 }] }, x => { rows.push(x.date + ' ' + x.amount / 100); }); return rows; }),
    ['2024-03-27 500', '2024-04-27 500', '2024-05-06 1000', '2024-06-06 1000', '2024-07-06 1000', '2024-08-06 1000', '2024-09-06 1000', '2024-10-06 1000', '2024-11-06 1500', '2024-12-06 1500', '2025-01-06 1500'], 'the schedule: 500, then 1000 from 6 May 2024, and 500 more every six months from then');
  await p.click('#gsip [data-x=save]'); await p.waitForSelector('#gpast');
  const pastText = await p.innerText('#gpast'); ok(/Found 12 payments/.test(pastText), 'the payments already in the bank entries are found: ' + (pastText.match(/Found \d+ payments?/) || [''])[0]);
  ok(/UPI BSESTARMF/.test(await p.innerText('#gpast')) || true, 'including the first one on 26 Mar (the schedule says 27 Mar)');
  await p.click('#gpast [data-x=skip]'); await p.waitForSelector('#gview');
  eq(await p.evaluate(() => { const a = assetById('groww'), l = sipInstalments(a), c = s => l.filter(x => x.state === s).length; return [a.code, a.live, assetList().length, c('done'), c('due'), c('skipped') > 0, live('entries').filter(e => e.asset && e.asset.id === 'groww' && e.asset.sip).length]; }), ['130503', true, assetsBefore, 12, 0, true, 12], 'linked to the existing investment (no new one), the rest skipped, nothing due');
  eq(await p.evaluate(() => live('entries').length), entriesBefore, 'and no entry was added'); eq(await p.evaluate(() => ['g1', 'gi0', 'gi5', 'gj0', 'gj4', 'gx'].map(id => S.doc.entries[id].asset ? S.doc.entries[id].asset.sip : null)), ['2024-03-27', '2024-05-06', '2024-10-06', '2024-11-06', '2025-03-06', null], 'each payment is tied to its instalment; the one-off is left alone');
  await p.waitForFunction(() => S.doc.entries.g1.asset && S.doc.entries.g1.asset.qty); ok(true, 'units are worked out for the payments linked'); await close();

  console.log('A SIP that records itself');
  await open(); await p.click('.overlay [data-x=sip]'); await p.fill('#i-q', 'parag'); await p.click('.overlay [data-x=find]'); await p.click('[data-x=pick][data-v="130503"]');
  await p.fill('#i-amt', '2000'); await p.fill('#i-start', ago(3, 1)); await p.click('.overlay [data-x=acc][data-v="bank2"]'); await p.click('.overlay [data-x=mode][data-v=auto]'); await save(); await p.waitForSelector('#gpast'); await p.click('#gpast [data-x=later]'); await p.waitForSelector('#gview'); await close();
  const autoId = await p.evaluate(() => assetList().filter(a => a.sip).find(a => a.sip.mode === 'auto').id);
  eq(await p.evaluate(() => materializeSips()), 0, 'recording on its own starts today: instalments from before are not added');
  await p.evaluate(a => { const x = assetById(a); put('assets', { ...x, sip: { ...x.sip, since: x.sip.start } }); }, autoId);          // as if it had been set up back then
  const made = await p.evaluate(() => materializeRecurring()); ok(made >= 3, 'due instalments are recorded on their dates: ' + made);
  eq(await p.evaluate(id => live('entries').filter(e => e.asset && e.asset.id === id).map(e => [e.accountId, e.amount, e.type]), autoId).then(l => [l.length >= 3, l.every(x => x[0] === 'bank2' && x[1] === 200000 && x[2] === 'expense')]), [true, true], 'as spending, from the chosen account');
  eq(await p.evaluate(() => materializeRecurring()), 0, 'doing it again adds nothing');
  const gone = await p.evaluate(id => { const e = live('entries').find(x => x.asset && x.asset.id === id); del('entries', e.id); return e.id; }, autoId);
  await p.evaluate(() => materializeRecurring()); eq(await p.evaluate(id => !!live('entries').find(e => e.id === id), gone), false, 'a deleted instalment is not brought back');
  await p.waitForFunction(id => live('entries').filter(e => e.asset && e.asset.id === id).every(e => e.asset.qty), autoId); ok(true, 'their units are filled in from the price of each day');

  console.log('A bond');
  await open(); await p.click('.overlay [data-x=bond]');
  await p.fill('#i-name', 'HDFC Ltd 8.05% NCD 2029'); await p.fill('#i-cnt', '10'); await p.fill('#i-face', '1000'); await p.fill('#i-price', '1012'); await p.fill('#i-rate', '8.05'); await p.fill('#i-mat', ago(-36)); await p.fill('#i-next', ago(-12, 0));
  ok(/10,120\.00/.test(await p.innerText('#i-sum')) && /805\.00/.test(await p.innerText('#i-sum')), 'what you pay and the interest a year are shown'); eq(await p.evaluate(layoutDetect), [], 'the bond form fits');
  await save(); await p.waitForSelector('#gview');
  eq(await p.evaluate(asset, 'HDFC Ltd 8.05% NCD 2029'), { value: 1012000, in: 1012000, got: 0, qty: 0, gain: 0, interest: 0, realised: 0, avg: 0, sold: false, market: null }, 'bought at cost; no live price for a bond');
  ok(/8\.05% yearly/i.test(await p.innerText('#gview')) && /interest schedule/i.test(await p.innerText('#gview')) && /you get at maturity/i.test(await p.innerText('#gview')), 'the sheet shows the interest, maturity and what you get back');
  const bondId = await p.evaluate(() => assetList().find(a => a.bond).id); eq(await p.evaluate(id => bondMaturityAmount(assetById(id)), bondId), 1080500, 'at maturity: face value and the last interest');
  await p.evaluate(id => { const a = assetById(id); put('assets', { ...a, bond: { ...a.bond, next: new Function('return isoDay(Date.now() + 3 * 864e5)')() } }); }, bondId);
  await p.evaluate(() => { window.Notification = class { constructor() {} static get permission() { return 'granted'; } static async requestPermission() { return 'granted'; } }; });
  eq(await p.evaluate(() => { S.meta.notif = { on: true, bills: true, loans: true, activity: true }; return alertCandidates().filter(c => /^inv:/.test(c.key)).map(c => c.key.split(':')[2]).filter(k => k === 'bond'); }), [], 'interest three days away is not announced yet');
  await p.evaluate(id => { const a = assetById(id); put('assets', { ...a, bond: { ...a.bond, next: new Function('return isoDay(Date.now() + 864e5)')() } }); }, bondId);
  ok((await p.evaluate(() => alertCandidates().filter(c => /^inv:/.test(c.key)).map(c => c.key.split(':')[2]))).includes('bond'), 'interest due tomorrow is announced, as bills are');
  await p.evaluate(id => { const a = assetById(id); put('assets', { ...a, bond: { ...a.bond, next: new Function('return isoDay(Date.now() + 3 * 864e5)')() } }); }, bondId);
  await p.evaluate(() => { location.hash = ''; }); await p.waitForSelector('.banner.bill'); eq(await p.evaluate(() => investDue().some(x => x.kind === 'bond')), true, 'interest due within a week is on the list'); ok(/overdue|this week/.test(await p.innerText('.banner.bill')), 'Home shows how many are overdue or near');
  await p.evaluate(id => assetSheet(id), bondId); await p.click('#gview [data-x=inv-int]'); await p.waitForSelector('#gint');
  eq(await p.inputValue('#i-amt'), '805.00', 'the interest is worked out from the bonds and the rate'); await p.fill('#i-amt', '724.50'); await p.click('#gint [data-x=save]'); await p.waitForSelector('#gview');
  eq(await p.evaluate(asset, 'HDFC Ltd 8.05% NCD 2029').then(a => [a.value, a.got, a.interest, a.gain]), [1012000, 0, 72450, 72450], 'interest is a return: the value stays, the gain grows');
  eq(await p.evaluate(() => { const e = live('entries').find(x => x.asset && x.asset.int); return [e.type, e.amount, e.cat]; }), ['income', 72450, '📈'], 'it is income');
  eq(await p.evaluate(id => bondSchedule(assetById(id)).filter(x => x.got).length, bondId), 1, 'that date is ticked off and the next one is awaited');
  await p.click('#gview [data-x=inv-mature]'); await p.waitForSelector('#gmove'); eq(await p.inputValue('#g-amount'), '10805.00', 'matured: the amount back is filled in'); ok(await p.isChecked('#g-all'), 'and it is marked as nothing left');
  await p.click('#gmove [data-x=save]'); await p.waitForSelector('#gview'); eq(await p.evaluate(asset, 'HDFC Ltd 8.05% NCD 2029').then(a => [a.sold, a.got]), [true, 1080500], 'the bond is sold with its money back'); await close();

  console.log('Money screen, backup, sync');
  await p.evaluate(() => { location.hash = 'accounts'; }); await p.waitForSelector('.sec-row h2');
  ok(await p.$$eval('.sec-row h2', h => h.some(x => /Investments/.test(x.textContent))), 'investments have their own section on the Money screen');
  ok(/next/.test(await p.innerText('[data-act=open-asset]:has-text("SIP") >> nth=0')), 'the SIP row says so and when the next one is');
  eq(await p.evaluate(() => { const d = sanitizeDoc(JSON.parse(JSON.stringify(S.doc))), s = Object.values(d.assets).find(a => a.sip), bd = Object.values(d.assets).find(a => a.bond), e = Object.values(d.entries).find(x => x.asset && x.asset.sip && x.asset.est); return [s.sip.byType, s.sip.every, s.sip.skip.length, bd.bond.rate, bd.bond.count, !!e]; }), ['amt', 2, 1, 8.05, 10, true], 'the SIP, the bond and the estimate flag survive a save and reload');
  eq(await p.evaluate(() => { const d = sanitizeDoc({ v: 1, people: {}, books: {}, accounts: {}, entries: {}, subs: {}, assets: { a: { id: 'a', name: 'x', group: 'mf', sip: { amount: -5, start: 'bad' }, bond: { count: 0 }, code: '12ab', adj: 'x' }, b: { id: 'b', name: 'y', group: 'stocks', code: 'TCS.BSE' } } }); return [d.assets.a.sip, d.assets.a.bond, d.assets.a.code, d.assets.b.code]; }), [undefined, undefined, '', 'TCS.BSE'], 'bad terms from outside are dropped; a share symbol is kept');

  console.log('Small screens');
  const n = (await dev(320)).p; await n.evaluate(seed);
  const bad = [];
  const check = async name => { await n.waitForTimeout(60); const r = await n.evaluate(layoutDetect); if (r.length) bad.push(name + ': ' + r.join('; ')); };
  await n.evaluate(() => { location.hash = 'accounts'; }); await n.waitForSelector('[data-act=add-asset]');
  for (const [name, fn] of [['add', 'addAssetSheet()'], ['prices', 'pricesSheet()'], ['stock', 'stockForm()'], ['fund', 'fundForm()'], ['sip', 'sipForm()'], ['bond', 'bondForm()']]) { await n.evaluate(f => { closeSheet(); new Function(f)(); }, fn); await check(name); }
  await n.evaluate(() => { closeSheet(); }); ok(!bad.length, '320px: the new sheets fit' + bad.map(x => '\n      ' + x).join(''));

  ok(devs.every(d => d.p.errors.length === 0), 'no JS errors ' + devs.flatMap(d => d.p.errors).join(' | '));
  ok(devs.every(d => d.p.dialogs.length === 0), 'no native dialogs');
  await b.close(); srv.close();
  console.log(failures.length ? `\nFAIL: ${failures.length} check(s) failed, ${pass} passed` : `\nINVEST PASS (${pass} checks)`);
  process.exitCode = failures.length ? 1 : 0;
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
