// Accounts: several currencies side by side, transfers (also across currencies), suggestions, migration, import and sync.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { makeDrive, newDevice, signIn, layoutDetect, addIndicFonts, more, pick } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

// run inside the page: accounts in two currencies and a month of movements, including both halves of several transfers
function seed() {
  const M = me().id, D = n => isoDay(Date.now() - n * 864e5), mm = x => Math.round(x * 100);
  const acc = (id, name, type, currency, opening = 0) => put('accounts', { id, name, type, currency, opening: mm(opening), openingDate: '', createdAt: now() });
  acc('snb', 'SNB', 'bank', 'SAR', 1000); acc('card', 'SAB card', 'card', 'SAR'); acc('nre', 'HDFC NRE', 'bank', 'INR', 5000);
  const e = (id, accountId, type, amount, desc, days, cat = '🧾') => put('entries', { id, bookId: 'my-money', accountId, type, desc, amount: mm(amount), paidBy: M, split: type === 'income' ? {} : { [M]: mm(amount) }, method: 'equal', date: D(days), cat, note: '', createdAt: now() });
  e('salary', 'snb', 'income', 10000, 'Payroll deposit', 9, '💼'); e('food', 'card', 'expense', 300, 'Restaurant', 8, '🍽️');
  e('payOut', 'snb', 'expense', 300, 'Card payment', 7); e('payIn', 'card', 'income', 300, 'Payment received', 6, '➕');
  e('atm', 'snb', 'expense', 500, 'ATM withdrawal', 5);
  e('sendOut', 'snb', 'expense', 1000, 'International money transfer', 4); e('sendIn', 'nre', 'income', 22500, 'NEFT CR remittance', 3, '➕');
  e('coffee', 'snb', 'expense', 20, 'Coffee', 2, '🍽️'); e('refund', 'card', 'income', 20, 'Cashback', 2, '↩️');   // same amount, but not money moving
}
const totals = () => ({ sarIn: 0, ...Object.fromEntries(['SAR', 'INR'].flatMap(c => { const rows = costRows(c); return [[c + 'in', rows.reduce((s, r) => s + r.inc, 0) / 100], [c + 'out', rows.reduce((s, r) => s + r.cost, 0) / 100], [c + 'bal', balanceOf(c) / 100]]; })) });

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [];
  const dev = async (drive = makeDrive(), o = {}) => { const d = await newDevice(b, URL, drive, o); devs.push(d); return d; };

  console.log('Existing data moves into an account');
  let { p } = await dev();
  await p.evaluate(() => { localStorage.setItem('sb.doc', JSON.stringify({ v: 1, people: { m: { id: 'm', name: 'Me', isMe: true, createdAt: 1, updatedAt: 1 } },
    books: { 'my-money': { id: 'my-money', name: 'My money', currency: 'INR', memberIds: ['m'], personal: true, updatedAt: 2 } },
    entries: { a: { id: 'a', bookId: 'my-money', type: 'income', desc: 'Old income', amount: 500000, paidBy: 'm', split: {}, date: '2026-01-10', updatedAt: 5 } } })); });
  await p.reload(); await p.waitForTimeout(200);
  eq(await p.evaluate(() => [S.doc.entries.a.accountId, S.doc.accounts['acc-main-INR'].currency, S.doc.entries.a.amount, balanceOf('INR'), accountList().length]), ['acc-main-INR', 'INR', 500000, 500000, 1], 'old entries get one main account in their currency, amounts unchanged');
  eq(await p.locator('.curswitch').count(), 0, 'a single currency shows no currency switch');

  console.log('Two currencies side by side');
  ({ p } = await dev()); await p.evaluate(seed);
  const before = await p.evaluate(totals);
  eq([before.SARbal, before.INRbal], [1000 + 10000 - 300 + 300 - 300 - 500 - 1000 + 20 - 20, 27500], 'each currency has its own balance');
  eq(await p.evaluate(() => [currencies().sort(), viewCurrency()]), [['INR', 'SAR'], 'INR'], 'both are offered; the default currency leads');
  await p.click('.curswitch [data-v=SAR]');
  ok(/SAR/.test(await p.innerText('main .hero')) && !/₹/.test(await p.innerText('main .hero')), 'switching shows riyals on Home');
  await p.evaluate(() => { location.hash = 'insights'; }); await p.waitForSelector('#nw');
  ok(/SAR/.test(await p.innerText('#nw')) && /₹/.test(await p.innerText('.hero-oth')), 'Insights follows, listing the other currency apart');
  await p.click('.curswitch [data-v=INR]'); ok(/₹/.test(await p.innerText('#nw')), 'and switches back');

  console.log('Suggested transfers');
  const found = await p.evaluate(() => transferSuggestions().map(s => [s.out.id, s.cash ? 'cash' : s.in.id]).sort());
  eq(found, [['atm', 'cash'], ['payOut', 'payIn']], 'the card payment and the cash withdrawal; no rate is known yet, and a coincidence is ignored');
  const cash = await p.evaluate(list => list.map(([desc, note]) => isCashOut({ desc, note })), [
    ['Cash withdrawal at City ATM', ''], ['Cash Withdrawal USD - Example Bank ATM', ''], ['Emergency Withdrawal - Example Bank ATM', ''],['ATW-416021XXXXXX1234-S1AB-CITY', ''], ['NWD-416021XXXXXX1234-CITY', ''], ['ATM withdrawal', ''],
    ['Corner Shop', 'POS purchase - Apple Pay · Corner Shop CARD:4160 mada ATM'], ['Online store', 'Internet Purchase Intl · ATM card'], ['.ATM FEES 2/2 TXN', ''], ['.DC INTL ATM TXN CHG+GST', ''], ['Cash withdrawal fee', ''], ['Lunch at ATM Diner', '']]);
  eq(cash, [true, true, true, true, true, true, false, false, false, false, false, false], 'only real withdrawals count as cash, not purchases or fees that mention an ATM');
  await p.click('.nav [data-v=transactions]'); await p.waitForSelector('.banner[data-act=review-transfers]');
  await p.click('[data-act=review-transfers]'); eq(await p.locator('.move').count(), 2, 'the review sheet lists them');
  await p.click('.move:has-text("ATM") [data-x=yes]'); await p.click('.move:has-text("Card payment") [data-x=yes]'); await p.click('.overlay [data-x=close]');
  const after = await p.evaluate(totals);
  eq([after.SARbal, after.SARout, after.SARin], [before.SARbal + 500, before.SARout - 800, before.SARin - 300], 'transfers leave income and spending; the withdrawn cash counts again, in a Cash account');
  eq(await p.evaluate(() => { const bal = accountBalances(); const cash = accountList().find(a => a.type === 'cash'); return [cash.currency, bal[cash.id] / 100, bal.card / 100, S.doc.entries.payIn.deleted]; }), ['SAR', 500, 20, true], 'cash holds 500, the card is paid off, and the second half is gone');
  await p.evaluate(() => { window.__undo = confirmTransfer({ out: S.doc.entries.coffee, in: S.doc.entries.refund }); window.__undo(); });
  eq(await p.evaluate(() => [S.doc.entries.coffee.type, S.doc.entries.refund.type]), ['expense', 'income'], 'confirming can be undone');
  await p.evaluate(() => dismissTransfer({ out: S.doc.entries.coffee, in: S.doc.entries.refund }));
  eq(await p.evaluate(() => S.doc.entries.coffee.skip), ['refund'], '"Not a transfer" is remembered');

  console.log('A transfer across currencies, in the form');
  await p.evaluate(() => { closeSheet(); setViewCurrency('SAR'); });
  await p.evaluate(() => entrySheet('sendOut')); await p.click('[data-x=type][data-v=transfer]');
  ok(await p.locator('[data-x=match]:has-text("NEFT")').count() === 1, 'editing the money sent offers the matching rupee entry');
  await p.click('[data-x=match]:has-text("NEFT")');
  eq([await p.inputValue('#eta'), /1 SAR = 22\.5 INR/.test(await p.innerText('#rate'))], ['22500.00', true], 'amount received is filled in and the rate shown');
  await p.click('#savebtn');
  const sent = await p.evaluate(() => { const t = S.doc.entries.sendOut; return [t.type, t.accountId, t.toAccountId, t.amount, t.toAmount, S.doc.entries.sendIn.deleted]; });
  eq(sent, ['transfer', 'snb', 'nre', 100000, 2250000, true], 'one transfer with both amounts replaces the two entries');
  const moved = await p.evaluate(totals);
  eq([moved.SARbal, moved.INRbal, moved.INRin, moved.SARout], [after.SARbal, after.INRbal, after.INRin - 22500, after.SARout - 1000], 'balances unchanged; neither side counts as income or spending');
  await p.evaluate(() => { const M = me().id; for (const [id, acc, type, amt, days] of [['s2', 'snb', 'expense', 40000, 1], ['r2', 'nre', 'income', 905000, 0]]) put('entries', { id, bookId: 'my-money', accountId: acc, type, desc: 'Transfer', amount: amt, paidBy: M, split: {}, method: 'equal', date: isoDay(Date.now() - days * 864e5), cat: '🧾', note: '', createdAt: now() }); });
  eq(await p.evaluate(() => transferSuggestions().filter(s => s.out.id === 's2').map(s => s.in.id)), ['r2'], 'after one recorded rate, a similar remittance is suggested');
  const odd = await p.evaluate(() => { const M = me().id, ids = ['s3', 'r3', 's4', 'r4'];
    for (const [id, acc, type, desc, amt, days] of [['s3', 'snb', 'expense', 'Transfer', 30000, 0], ['r3', 'nre', 'income', 'Transfer', 678000, 1], ['s4', 'snb', 'expense', 'Groceries', 12000, 1], ['r4', 'nre', 'income', 'Transfer', 270000, 0]]) put('entries', { id, bookId: 'my-money', accountId: acc, type, desc, amount: amt, paidBy: M, split: {}, method: 'equal', date: isoDay(Date.now() - days * 864e5), cat: '🧾', note: '', createdAt: now() });
    const found = transferSuggestions().filter(s => ids.includes(s.out.id)).map(s => s.out.id); ids.forEach(id => del('entries', id)); return found; });
  eq(odd, [], 'but not money that arrived before it was sent, or an amount that fits by chance when the sender says nothing of a transfer');
  await p.click('.fab'); await p.click('[data-x=type][data-v=transfer]'); await p.fill('#ea', '50'); await pick(p, 'picktoacc', 'nre'); await p.click('#savebtn');
  ok(/amount received/i.test(await p.innerText('#toast')), 'a cross-currency transfer needs the amount received');
  await p.fill('#eta', '1,125'); await p.click('#savebtn');
  eq(await p.evaluate(() => { const t = live('entries').find(e => e.type === 'transfer' && e.amount === 5000); return [t.toAmount, accountOf(t).currency]; }), [112500, 'SAR'], 'a new transfer stores both amounts');

  console.log('Entries and accounts');
  await p.click('.fab'); await pick(p, 'pickacc', 'card'); await p.fill('#ea', '75'); await p.fill('#ed', 'On the card'); await p.click('#savebtn');
  eq(await p.evaluate(() => live('entries').find(e => e.desc === 'On the card').accountId), 'card', 'an expense is recorded on the chosen account');
  await p.click('.nav [data-v=accounts]'); await p.click('[data-act=add-account]'); await p.fill('#an', 'Fixed deposit'); await p.click('[data-x=atype][data-v=deposit]'); await p.fill('#ab', '2,000'); await p.fill('#ar', '5'); await p.click('[data-x=asave]');
  ok(/Fixed deposit[\s\S]*5% a year/.test(await p.innerText('main')), 'a deposit account shows its balance and rate');
  await p.click('.acc:has-text("SNB")'); await p.waitForSelector('main .tx');
  eq(await p.evaluate(() => [location.hash, S.ui.acc, document.querySelectorAll('.tx').length > 0]), ['#transactions', 'snb', true], 'tapping an account lists its transactions');
  await p.click('.nav [data-v=accounts]'); await p.click('[data-act=edit-account][data-id=snb]'); await p.click('[data-x=adel]'); ok(/has entries/i.test(await p.innerText('#toast')), 'an account with entries cannot be deleted');
  await p.click('.overlay [data-x=close]'); await p.click('.nav [data-v=transactions]');
  await p.click('[data-act=filter]'); await p.click('[data-x=facc][data-v=snb]'); await p.click('#flt [data-x=fapply]'); await p.waitForSelector('.tag.on');
  eq(await p.evaluate(() => [S.ui.acc, !!document.querySelector('.overlay'), [...document.querySelectorAll('main .tx')].every(t => /SNB/.test(t.textContent))]), ['snb', false, true], 'the Filter sheet shows one account’s transactions');
  await p.click('.tag.on'); eq(await p.evaluate(() => S.ui.acc), null, 'its tag clears the filter');
  await p.click('[data-act=filter]'); await p.click('[data-x=fcur][data-v=INR]'); eq(await p.evaluate(() => [viewCurrency(), [...document.querySelectorAll('[data-x=facc]')].map(b => b.dataset.v).includes('snb')]), ['SAR', false], 'choosing a currency offers that currency’s accounts, and changes nothing until Apply');
  await p.click('[data-x=fcur][data-v=SAR]'); await p.click('.overlay [data-x=close]'); await p.click('.nav [data-v=accounts]');
  await p.evaluate(() => settingsSheet()); eq(await p.locator('[data-x=pcur]').count(), 0, 'with several currencies there is no switch-everything setting');
  await p.click('.overlay [data-x=close]'); eq(await p.evaluate(() => { changeCurrency('my-money', 'USD'); return currencies().sort(); }), ['INR', 'SAR'], 'and nothing can relabel every account');

  console.log('Cash in hand');
  const K = (await dev()).p; await K.evaluate(seed); await K.evaluate(() => { put('accounts', { id: 'hand', name: '', type: 'cash', currency: 'SAR', opening: 50000, openingDate: '', createdAt: now() }); setViewCurrency('SAR'); });
  const held = () => K.evaluate(() => [accountBalances().hand, live('entries').filter(e => e.accountId === 'hand').length]);
  await K.click('.nav [data-v=accounts]'); await K.click('[data-act=cash-count][data-id=hand]');
  await K.click('[data-x=csave]'); ok(/enter an amount/i.test(await K.innerText('#toast')), 'an amount is needed');
  await K.fill('#cv', '120'); eq([/SAR.380\.00 will be recorded as spent/.test(await K.innerText('#chint')), await K.isVisible('#ccats')], [true, true], 'less cash than shown: the rest will be spending, with a category');
  await K.click('[data-x=ccat][data-v="🛒"]'); await K.click('[data-x=csave]');
  eq(await held(), [12000, 1], 'the account now holds what was typed');
  eq(await K.evaluate(() => { const e = live('entries').find(x => x.accountId === 'hand'); return [e.type, e.amount, e.cat, e.date === isoDay(Date.now())]; }), ['expense', 38000, '🛒', true], 'recorded as one expense today');
  await K.click('#toast button'); eq(await held(), [50000, 0], 'and it can be undone');
  await K.click('[data-act=cash-count][data-id=hand]'); await K.fill('#cv', '650'); eq([/received/.test(await K.innerText('#chint')), await K.isVisible('#ccats')], [true, false], 'more cash than shown is money received');
  await K.press('#cv', 'Enter'); eq(await held(), [65000, 1], 'saved with the Enter key');
  await K.click('[data-act=cash-count][data-id=hand]'); await K.fill('#cv', '650'); await K.click('[data-x=csave]'); eq(await held(), [65000, 1], 'a matching amount records nothing');
  await K.click('[data-act=cash-count][data-id=hand]'); await K.fill('#cv', '0'); await K.click('[data-x=csave]'); eq((await held())[0], 0, 'nothing left is allowed');
  eq(await K.locator('[data-act=cash-count][data-id=card]').count(), 0, 'only cash accounts offer it');

  console.log('The Saudi riyal sign');
  const R = (await dev(makeDrive(), { riyal: true })).p; await R.evaluate(seed);
  eq(await R.evaluate(() => [fmt(123456, 'SAR'), fmt(-50, 'SAR'), curTitle('SAR'), fmt(123456, 'INR'), fmt(100, 'CHF'), parseMoney(fmt(123456, 'SAR'), 'SAR')]),
    ['\u20c1\u00a01,234.56', '-\u20c1\u00a00.50', '\u20c1 SAR', '₹1,234.56', 'CHF\u00a01.00', 123456], 'riyals carry the new sign, apart from the number, and read back; other currencies are as before');
  await R.click('.curswitch [data-v=SAR]'); ok(/\u20c1/.test(await R.innerText('main .hero')), 'and it shows on screen');
  const N = (await dev(makeDrive(), { riyal: false })).p;
  eq(await N.evaluate(() => [fmt(123456, 'SAR'), curTitle('SAR')]), ['SAR\u00a01,234.56', 'SAR'], 'a device that cannot draw it shows the code instead of an empty box');
  const D = (await dev(makeDrive(), { riyal: 'device' })).p;
  eq(await D.evaluate(() => [typeof riyalDrawn(), ['SAR', '\u20c1'].includes(symbol('SAR'))]), ['boolean', true], 'the device is asked which it can do');

  console.log('Import and sync keep every currency');
  const exported = await p.evaluate(() => JSON.parse(JSON.stringify(S.doc)));
  const C = (await dev(makeDrive(), { locale: 'en-IN' })).p; await C.evaluate(d => importBackup(d), exported);
  eq(await C.evaluate(totals), await p.evaluate(totals), 'a backup restores the same totals');
  eq(await C.evaluate(() => accountList().map(a => a.id).sort()), await p.evaluate(() => accountList().map(a => a.id).sort()), 'with exactly the same accounts');
  const F = (await dev()).p; await F.evaluate(() => importBackup({ people: {}, books: {}, entries: {}, accounts: { x: { id: 'x', name: 'Only', type: 'bank', currency: 'SAR', updatedAt: 2 } } }));
  eq(await F.evaluate(() => accountList().map(a => a.id)), ['x'], 'a fresh app drops its empty automatic account when the backup brings its own');
  const old = cur => ({ v: 1, people: { ['o' + cur]: { id: 'o' + cur, name: 'Me', isMe: true, createdAt: 2, updatedAt: 1 } }, books: { 'my-money': { id: 'my-money', name: 'My money', currency: cur, memberIds: ['o' + cur], personal: true, createdAt: 1, updatedAt: 2 } },
    entries: { ['e' + cur]: { id: 'e' + cur, bookId: 'my-money', type: 'income', desc: cur, amount: 10000, paidBy: 'o' + cur, split: {}, date: '2026-02-01', updatedAt: 3 } } });
  const O = (await dev()).p; await O.evaluate(d => importBackup(d), old('INR')); await O.evaluate(d => importBackup(d), old('SAR'));
  eq(await O.evaluate(() => [balanceOf('INR'), balanceOf('SAR'), entryCur(S.doc.entries.eINR), entryCur(S.doc.entries.eSAR)]), [10000, 10000, 'INR', 'SAR'], 'older backups in different currencies no longer relabel each other');
  const drive = makeDrive(), X = await dev(drive), Y = await dev(drive);
  await X.p.evaluate(seed); await signIn(X.p); await signIn(Y.p);
  eq(await Y.p.evaluate(() => [accountList().map(a => a.id).sort(), balanceOf('SAR'), balanceOf('INR')]), await X.p.evaluate(() => [accountList().map(a => a.id).sort(), balanceOf('SAR'), balanceOf('INR')]), 'a second device receives the same accounts and balances');
  for (const d of [Y, X, Y, X]) { await d.p.evaluate(() => sync(true)); await d.p.waitForTimeout(500); }
  const uploads = drive.uploads; for (const d of [X, Y]) await d.p.evaluate(() => sync(true));
  eq(drive.uploads, uploads, 'and the devices settle');

  console.log('Layout in six languages');
  ({ p } = await dev(makeDrive(), { width: 320 })); await addIndicFonts(p); await p.evaluate(seed);
  const bad = [];
  for (const lang of ['en', 'hi', 'bn', 'mr', 'te', 'ta']) {
    await p.evaluate(l => setLang(l), lang);
    for (const [name, open] of [['transfer form', () => { entrySheet('sendOut'); document.querySelector('[data-x=type][data-v=transfer]').click(); document.querySelector('[data-x=match]').click(); }],
      ['expense form', () => entrySheet(null, null, 'my-money')], ['cash form', () => { cashSheet(cashAccount('SAR').id); const i = document.querySelector('#cv'); i.value = '1234567.89'; i.dispatchEvent(new Event('input', { bubbles: true })); }], ['account form', () => accountSheet('card')], ['review', () => transferSheet()]]) {
      await p.evaluate(open); await p.waitForTimeout(60);
      const r = await p.evaluate(layoutDetect); if (r.length) bad.push(`${lang} ${name}: ${r.slice(0, 2).join(', ')}`);
      await p.evaluate(() => closeSheet());
    }
    for (const tab of ['', 'transactions', 'accounts']) {
      await p.evaluate(t => { location.hash = t; route(); }, tab); await p.waitForTimeout(60);
      if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 || /NaN|undefined|\[object/.test(document.querySelector('#app').innerText))) bad.push(`${lang} ${tab}`);
    }
  }
  ok(!bad.length, 'forms and screens fit at 320px' + (bad.length ? ': ' + bad.slice(0, 5).join(' | ') : ''));

  eq(devs.flatMap(d => d.p.errors), [], 'no page errors');
  await b.close(); srv.close();
  console.log(failures.length ? `\nFAIL: ${failures.length} check(s) failed, ${pass} passed` : `\nPASS (${pass})`);
  process.exitCode = failures.length ? 1 : 0;
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
