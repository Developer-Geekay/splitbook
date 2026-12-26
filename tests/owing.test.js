// Lent and borrowed: tracked per person and recorded as income / spending, instalments, the monthly breakdown, net worth, sync and layout.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { backup, restore, makeDrive, newDevice, signIn, layoutDetect, addIndicFonts, ownMenu, ownWho } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

function seed() {
  const acc = (id, name, type, currency, opening) => put('accounts', { id, name, type, currency, opening, openingDate: '', createdAt: now() });
  acc('bank', 'My bank', 'bank', 'INR', 10000000); acc('wallet', 'Pocket', 'cash', 'INR', 500000); acc('riyal', 'Riyal bank', 'bank', 'SAR', 1000000);
  put('entries', { id: 'pay', bookId: 'my-money', accountId: 'bank', type: 'income', desc: 'Salary', amount: 5000000, paidBy: me().id, split: {}, method: 'equal', date: isoDay(Date.now()), cat: '💼', note: '', createdAt: now() });
  setViewCurrency('INR');
}
const books = () => { const r = costRows('INR'); return { in: r.reduce((s, x) => s + x.inc, 0), out: r.reduce((s, x) => s + x.cost, 0), bank: accountBalances().bank, have: balanceOf('INR'), worth: insightsData().netWorth }; };
const item = name => { const r = owingReport().find(x => x.name === name); return r && { side: r.side, group: r.group, given: r.given, back: r.returned, left: r.outstanding, settled: r.settled, cur: r.currency, paid: r.emi && r.emi.paid, due: r.due }; };

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [];
  const dev = async (drive = makeDrive(), o = {}) => { const d = await newDevice(b, URL, drive, o); devs.push(d); return d; };
  const drive = makeDrive(), { p } = await dev(drive);
  await p.evaluate(seed);
  const day = n => p.evaluate(n => isoDay(Date.now() + n * 864e5), n);
  const save = async () => { await p.click('.overlay [data-x=save]'); await p.waitForTimeout(120); const n = await p.$('.picker [data-v=new]'); if (n) await n.click(); };      // an entry that looks the same is offered for linking; these steps add a new one
  const close = () => p.click('.overlay [data-x=close]');
  const toast = () => p.innerText('#toast');

  console.log('The Money screen');
  await p.evaluate(() => { location.hash = 'accounts'; }); await p.waitForSelector('[data-act=add-account]');
  eq(await p.evaluate(() => [document.querySelector('.top h1').textContent, [...document.querySelectorAll('main .sec-row h2')].map(h => h.textContent.trim())]), ['Accounts', ['Accounts']], 'the Accounts page lists the accounts');
  const start0 = await p.evaluate(books);

  console.log('Lending from an account');
  await p.evaluate(() => { location.hash = 'assets'; }); await p.waitForSelector('[data-act=add-asset]'); await p.click('[data-act=add-asset]'); await p.click('.overlay [data-x=lent]');
  await save(); ok(/enter a name/i.test(await toast()), 'a name is needed');
  await ownWho(p, 'Ravi'); await save(); ok(/enter an amount/i.test(await toast()), 'and an amount');
  await p.click('#o-groups [data-v=family]'); await p.click('.overlay [data-x=acc][data-v=bank]'); await p.fill('#o-amount', '20000'); await p.fill('#o-due', await day(3)); await save();
  eq(await p.evaluate(item, 'Ravi'), { side: 'lent', group: 'family', given: 2000000, back: 0, left: 2000000, settled: false, cur: 'INR', paid: null, due: await day(3) }, 'recorded as owed to me');
  eq(await p.evaluate(books), { ...start0, out: start0.out + 2000000, bank: start0.bank - 2000000, have: start0.have - 2000000 }, 'it is spending on that day: the account goes down, and net worth stays because it is owed back');
  eq(await p.evaluate(() => { const e = live('entries').find(x => x.desc === 'Lent to Ravi'); return [e.type, e.amount, e.accountId, e.cat, e.owe.id === owingList()[0].id, e.date === isoDay(Date.now())]; }), ['expense', 2000000, 'bank', '💸', true, true], 'recorded as an ordinary expense linked to Ravi');
  eq(await p.evaluate(() => [accountList().map(a => a.id).sort(), mainAccount('INR').owing === undefined]), [['acc-main-INR', 'bank', 'riyal', 'wallet'].sort(), true], 'a person is not offered as an account to pay from');
  ok(/Ravi/.test(await p.innerText('main')) && /₹20,000\.00/.test(await p.innerText('main')), 'listed with what is outstanding');

  console.log('Getting it back');
  await p.click('[data-act=open-owing]:has-text("Ravi")'); await p.click('.overlay [data-x=back]');
  eq(await p.inputValue('#m-amount'), '20000.00', 'the whole amount is suggested');
  await p.fill('#m-amount', '25000'); await save(); ok(/more than what is outstanding/i.test(await toast()), 'more than is owed is refused');
  await p.fill('#m-amount', '8000'); await p.click('.overlay [data-x=acc][data-v=wallet]'); await save();
  await p.waitForSelector('#oview');
  eq(await p.evaluate(item, 'Ravi'), { side: 'lent', group: 'family', given: 2000000, back: 800000, left: 1200000, settled: false, cur: 'INR', paid: null, due: await day(3) }, 'part returned, into cash');
  eq(await p.evaluate(books).then(b => [b.in, b.out, b.worth]), [start0.in + 800000, start0.out + 2000000, start0.worth], 'what comes back is income, and net worth does not change');
  eq(await p.evaluate(() => accountBalances().wallet), 1300000, 'cash goes up');
  eq(await p.locator('#oview .mv').count(), 2, 'both movements are listed');
  await p.click('#oview .mv:has-text("Returned by Ravi")'); ok(/Edit payment/.test(await p.innerText('.sheet')), 'a payment can be opened');
  await p.fill('#m-amount', '9000'); await save(); await p.waitForSelector('#oview'); eq((await p.evaluate(item, 'Ravi')).left, 1100000, 'and corrected');
  await p.click('#oview .mv:has-text("Returned by Ravi")'); await p.click('.overlay [data-x=del]'); eq((await p.evaluate(item, 'Ravi')).left, 2000000, 'or deleted');
  await p.click('#toast button'); eq((await p.evaluate(item, 'Ravi')).left, 1100000, 'and restored');
  await ownMenu(p, 'more'); await p.fill('#m-amount', '1000'); await p.click('.overlay [data-x=acc][data-v=bank]'); await save(); await p.waitForSelector('#oview');
  eq(await p.evaluate(item, 'Ravi').then(r => [r.given, r.back, r.left]), [2100000, 900000, 1200000], 'lending more adds to what was given');
  await p.click('#oview [data-x=back]'); await save(); await p.waitForSelector('#oview');
  eq(await p.evaluate(item, 'Ravi').then(r => [r.left, r.settled, r.due]), [0, true, ''], 'repaid in full: settled, with no due date');
  ok(!(await p.$('#oview [data-x=back]')), 'nothing left to record');
  await close(); ok(/Settled · 1/.test(await p.innerText('main')), 'settled ones are tucked away');

  console.log('Money lent before it was recorded here');
  const beforeOld = await p.evaluate(books);
  await p.evaluate(() => { location.hash = 'assets'; }); await p.waitForSelector('[data-act=add-asset]'); await p.click('[data-act=add-asset]'); await p.click('.overlay [data-x=lent]'); await ownWho(p, 'Old friend'); await p.click('.overlay [data-x=acc][data-v=""]');
  await p.fill('#o-amount', '5000'); await p.fill('#o-before', '6000'); await save(); ok(/more than the amount/i.test(await toast()), 'returned cannot exceed the amount');
  await p.fill('#o-before', '1500'); await save();
  eq(await p.evaluate(item, 'Old friend').then(r => [r.given, r.back, r.left]), [500000, 150000, 350000], 'what had already come back is remembered');
  eq(await p.evaluate(books), { ...beforeOld, worth: beforeOld.worth + 350000 }, 'no entry is added and no account changes; net worth includes what is owed');
  await p.click('[data-act=open-owing]:has-text("Old friend")'); await ownMenu(p, 'edit'); await p.fill('#o-amount', '4000'); await ownWho(p, 'School friend'); await save(); await p.waitForSelector('#oview');
  eq(await p.evaluate(item, 'School friend').then(r => [r.given, r.back, r.left]), [400000, 150000, 250000], 'it can be corrected while there are no payments');
  await close();

  console.log('A loan repaid monthly');
  const beforeLoan = await p.evaluate(books);
  await p.evaluate(() => { location.hash = 'liabilities'; }); await p.waitForSelector('[data-act=add-liability]'); await p.evaluate(() => owingForm(null, 'borrowed')); await p.click('#o-groups [data-v=loan]'); await p.click('#o-instal [data-v="1"]'); await ownWho(p, 'Phone EMI');
  await p.click('.overlay [data-x=acc][data-v=bank]'); await p.fill('#o-emiAmt', '9000'); await save(); ok(/number of months/i.test(await toast()), 'the months are needed');
  await p.fill('#o-months', '12'); ok(/₹1,08,000\.00 to repay in all/.test(await p.innerText('#o-total')), 'the total is worked out');
  await p.fill('#o-first', await day(2)); await p.fill('#o-received', '120000'); await save(); ok(/cannot be more than what you repay/i.test(await toast()), 'more than the repayments cannot arrive');
  await p.fill('#o-received', '100000'); await save();
  eq(await p.evaluate(item, 'Phone EMI'), { side: 'borrowed', group: 'loan', given: 10800000, back: 0, left: 10800000, settled: false, cur: 'INR', paid: 0, due: await day(2) }, 'everything still to pay is owed');
  eq(await p.evaluate(books), { ...beforeLoan, in: beforeLoan.in + 10000000, bank: beforeLoan.bank + 10000000, have: beforeLoan.have + 10000000, worth: beforeLoan.worth - 800000 }, 'the money arrives as income, and the charges lower net worth');
  ok(await p.evaluate(() => /Phone EMI/.test(document.querySelector('#app').innerText)), 'listed under Borrowed');
  await p.evaluate(() => { location.hash = 'notifications'; }); await p.waitForSelector('[data-act=notif-item]:has-text("Phone EMI")'); ok(/Phone EMI/.test(await p.innerText('main')) && /Due in 2d/.test(await p.innerText('main')), 'Notifications lists it before the instalment is due');
  await p.click('[data-act=notif-item]:has-text("Phone EMI")'); await p.click('.sheet [data-x=go]'); await p.waitForSelector('#oview'); ok(/0 of 12 paid/.test(await p.innerText('#oview')), 'and opens it');
  await p.click('#oview [data-x=back]'); eq(await p.inputValue('#m-amount'), '9000.00', 'the instalment is filled in'); await save(); await p.waitForSelector('#oview');
  const second = await p.evaluate(() => addMonthsTo(isoDay(Date.now() + 2 * 864e5), 1));
  eq(await p.evaluate(item, 'Phone EMI').then(r => [r.paid, r.left, r.due]), [1, 9900000, second], 'one paid; the next date moves on a month');
  eq(await p.evaluate(() => { const e = live('entries').find(x => x.desc === 'EMI · Phone EMI'), who = owingOf(e); return [e.type, e.amount, owingLabel(who), accountName(accountOf(e))]; }), ['expense', 900000, 'Loan', 'My bank'], 'the instalment is an expense under the Loan group, from the account used');
  await p.click('#oview [data-x=menu]'); ok(!(await p.$('.picker [data-v=more]')) && !!(await p.$('.picker [data-v=link]')), 'a fixed plan offers no “borrow more”'); await p.click('.picker [data-x=x]');
  await ownMenu(p, 'edit'); await p.fill('#o-months', '10'); await save(); ok(/cannot be more than what you repay/i.test(await toast()), 'a plan cannot repay less than was received');
  await p.fill('#o-months', '14'); await save(); await p.waitForSelector('#oview');
  eq(await p.evaluate(item, 'Phone EMI').then(r => [r.given, r.back, r.left]), [12600000, 900000, 11700000], 'a changed plan changes what is left');
  eq(await p.evaluate(books).then(b => b.in), beforeLoan.in + 10000000, 'without changing the money that was received');
  await close();
  await p.evaluate(() => { location.hash = 'liabilities'; }); await p.waitForSelector('[data-act=add-liability]'); await p.evaluate(() => owingForm(null, 'borrowed')); await p.click('#o-groups [data-v=loan]'); await p.click('#o-instal [data-v="1"]'); await ownWho(p, 'Bike EMI');
  await p.click('.overlay [data-x=acc][data-v=""]'); await p.fill('#o-emiAmt', '2500'); await p.fill('#o-months', '24'); await p.fill('#o-first', '2026-01-31'); await p.fill('#o-paid', '25'); await save(); ok(/cannot be more than the number/i.test(await toast()), 'paid instalments cannot exceed the months');
  await p.fill('#o-paid', '1'); await save();
  eq(await p.evaluate(item, 'Bike EMI').then(r => [r.paid, r.left, r.due]), [1, 5750000, '2026-02-28'], 'an old plan starts part paid, and month ends are handled');
  eq(await p.evaluate(() => owingReport()[0].name), 'Bike EMI', 'the most overdue comes first');
  ok(/Overdue by/.test(await p.innerText('main')), 'and is marked');

  console.log('Another currency');
  await p.evaluate(() => { location.hash = 'liabilities'; }); await p.waitForSelector('[data-act=add-liability]'); await p.evaluate(() => owingForm(null, 'borrowed')); await ownWho(p, 'Colleague'); await p.click('.overlay [data-x=acc][data-v=riyal]'); await p.fill('#o-amount', '500'); await save();
  await p.click('[data-act=open-owing]:has-text("Colleague")'); await p.click('#oview [data-x=back]'); await p.fill('#m-amount', '100'); await p.click('.overlay [data-x=acc][data-v=bank]');
  await save(); ok(/enter an amount/i.test(await toast()), 'paying from another currency asks for that amount too');
  const bankBefore = await p.evaluate(() => accountBalances().bank); await p.fill('#m-other', '2250'); await save(); await p.waitForSelector('#oview');
  eq(await p.evaluate(() => [owingReport().find(r => r.name === 'Colleague').outstanding, accountBalances().riyal, accountBalances().bank]), [40000, 1050000, bankBefore - 225000], 'riyals owed go down, rupees leave the bank');
  eq(await p.evaluate(() => { const e = live('entries').find(x => x.desc === 'Repaid Colleague'); return [entryCur(e), e.amount, e.owe.value]; }), ['INR', 225000, 10000], 'the entry is in rupees and remembers the riyals');
  await close();
  eq(await p.evaluate(() => [owingTotals('SAR'), owingTotals('INR').lent]), [{ lent: 0, borrowed: 40000 }, 250000], 'currencies are kept apart');
  eq(await p.evaluate(() => { const d = insightsData(); const worth = c => balanceOf(c) + owingTotals(c).lent - owingTotals(c).borrowed; return [d.netWorth === worth('INR'), d.owed, d.series[d.series.length - 1].v === worth('INR')]; }), [true, 250000, true], 'Insights net worth, “owed to you” and the 12-month line agree');
  ok(await p.evaluate(() => insightsData().findings.some(f => f.act && f.act.act === 'open-owing')), 'the money check-up flags the overdue payment');
  await p.evaluate(() => { location.hash = 'accounts'; }); await p.evaluate(() => { location.hash = 'insights'; }); await p.waitForSelector('.hero'); ok(await p.evaluate(() => { const text = document.querySelector('main').innerText; return /SAR/.test(text) && /Liabilities/.test(text) && /Owed to you/.test(text); }), 'Insights shows other currencies and what is owed each way');

  console.log('Among the other transactions');
  await p.evaluate(() => { setViewCurrency('INR'); location.hash = 'transactions'; }); await p.waitForSelector('.tx');
  ok(/Lent · Family · My bank/.test(await p.innerText('.tx:has-text("Lent to Ravi") >> nth=0')) && /Loan · My bank/.test(await p.innerText('.tx:has-text("EMI · Phone EMI")')), 'each row shows the parent group, category and account');
  await p.click('.tx:has-text("Returned by Ravi") >> nth=0'); ok(/Edit payment/.test(await p.innerText('.sheet')), 'it opens in the payment form'); await close();
  await p.click('#oview [data-x=close]');
  eq(await p.evaluate(() => { entrySheet(null, null, 'my-money'); document.querySelector('[data-x=type][data-v=transfer]').click(); const t = document.querySelector('.overlay').innerText; closeSheet(); return /Ravi|Colleague|Phone EMI/.test(t); }), false, 'people are not offered as accounts');
  eq(await p.evaluate(() => transferSuggestions().length), 0, 'and these entries are never suggested as transfers');
  eq(await p.evaluate(() => { const d = insightsData(); return [d.outliers.length, d.dups.length]; }), [0, 0], 'nor reported as unusual or duplicate spending');

  console.log('Month by month');
  await p.evaluate(() => { put('entries', { id: 'food', bookId: 'my-money', accountId: 'wallet', type: 'expense', desc: 'Lunch', amount: 25000, paidBy: me().id, split: { [me().id]: 25000 }, method: 'equal', date: isoDay(Date.now()), cat: '🍽️', note: '', createdAt: now() }); location.hash = 'insights'; });
  await p.waitForSelector('#month');
  const D = await p.evaluate(() => { const d = monthBreakdown(isoDay(Date.now()).slice(0, 7), 'INR'), flat = g => g.map(x => [x.name, x.v, x.rows.map(r => [r.name, r.v, r.accounts.map(a => a[0]).sort()])]); const r = costRows('INR').filter(x => x.date.startsWith(isoDay(Date.now()).slice(0, 7)));
    return { inc: flat(d.inc), exp: flat(d.exp), sums: [sumBy(d.inc, x => x.v) === sumBy(r, x => x.inc), sumBy(d.exp, x => x.v) === sumBy(r, x => x.cost)] }; });
  eq(D.exp.map(g => g[0]).sort(), ['Borrowed', 'Everyday', 'Lent', 'Loan'], 'spending is grouped by parent');
  eq(D.exp.find(g => g[0] === 'Everyday'), ['Everyday', 25000, [['Food', 25000, ['Pocket']]]], 'then by category, with the account');
  eq(D.exp.find(g => g[0] === 'Loan'), ['Loan', 900000, [['Phone EMI', 900000, ['My bank']]]], 'instalments show the loan and the account that paid');
  eq(D.inc.map(g => g[0]).sort(), ['Earnings', 'Lent', 'Loan'], 'income is grouped the same way');
  eq(D.sums, [true, true], 'and the groups add up to the month’s totals');
  const card = await p.innerText('#month'); ok(/Income/.test(card) && /Spending/.test(card) && /Phone EMI/.test(card) && /Pocket/.test(card), 'shown on Insights');
  ok(await p.isDisabled('#month [data-act=month][data-v="1"]'), 'there is no month after this one');
  await p.click('#month [data-act=month][data-v="-1"]'); ok(/Nothing recorded/.test(await p.innerText('#month')), 'an earlier, empty month says so');
  await p.click('#month [data-act=month][data-v="1"]'); ok(/Phone EMI/.test(await p.innerText('#month')), 'and forward returns');

  console.log('Linking entries already recorded');
  await p.evaluate(() => { const M = me().id, add = (id, accountId, type, desc, amount, days) => put('entries', { id, bookId: 'my-money', accountId, type, desc, amount, paidBy: M, split: type === 'income' ? {} : { [M]: amount }, method: 'equal', date: isoDay(Date.now() - days * 864e5), cat: '🧾', note: '', createdAt: now() });
    add('s1', 'bank', 'expense', 'NEFT to MANOJ', 3000000, 40); add('s2', 'bank', 'income', 'NEFT from MANOJ', 1000000, 20); add('s3', 'wallet', 'income', 'Cash from Manoj', 500000, 5); add('other', 'bank', 'income', 'Refund', 100000, 1); add('sar', 'riyal', 'income', 'Manoj in riyals', 10000, 2);
    location.hash = 'accounts'; });
  const unlinked = await p.evaluate(books);
  await p.evaluate(() => { location.hash = 'assets'; }); await p.waitForSelector('[data-act=add-asset]'); await p.click('[data-act=add-asset]'); await p.click('.overlay [data-x=lent]'); await ownWho(p, 'Manoj'); await p.click('.overlay [data-x=acc][data-v=""]'); ok(/link recorded entries next/i.test(await p.innerText('.overlay')), 'a person can be added with no amount'); await save();
  await p.waitForSelector('#olink'); ok(true, 'which goes straight to linking');
  await p.click('#olink [data-x=close]'); await p.click('#oview [data-x=close]'); ok(await p.isVisible('[data-act=open-owing]:has-text("Manoj")') && !(await p.evaluate(item, 'Manoj')).settled, 'and is listed as open, not settled');
  await p.click('[data-act=open-owing]:has-text("Manoj")'); ok(!(await p.$('#oview [data-x=back]')), 'with nothing to repay yet'); await ownMenu(p, 'link');
  eq(await p.$$eval('#ofound [data-x=pick]', e => e.slice(0, 4).map(x => x.dataset.v)).then(a => a.sort()), ['s1', 's2', 's3', 'sar'], 'entries carrying the name come first');
  ok(/Counts as repaid/.test(await p.innerText('#ofound [data-v=s2]')) && /Adds to what you lent/.test(await p.innerText('#ofound [data-v=s1]')), 'each says what it would count as');
  await p.click('#ofound [data-v=s2]'); await p.click('#ofound [data-x=linkticked]'); ok(/more than what is outstanding/i.test(await toast()), 'a repayment cannot come before there is something to repay'); await p.click('#ofound [data-v=s2]');
  await p.click('#ofound [data-v=s1]'); await p.click('#ofound [data-x=linkticked]'); await p.waitForSelector('#oview');
  const mj = await p.evaluate(() => owingList().find(a => a.name === 'Manoj').id);
  await p.click('#oview [data-x=back]'); await p.click('#omove [data-x=link]'); ok(!!(await p.$('#olink')), '“Record repayment” offers the recorded ones too');
  await p.fill('#oq', 'neft from'); await p.click('#ofound [data-v=s2]'); await p.click('#ofound [data-x=linkticked]'); await p.waitForSelector('#oview');
  eq(await p.evaluate(item, 'Manoj').then(r => [r.given, r.back, r.left]), [3000000, 1000000, 2000000], 'lent and repaid come from the linked entries');
  eq(await p.evaluate(books).then(b => [b.in, b.out, b.bank, b.have]), [unlinked.in, unlinked.out, unlinked.bank, unlinked.have], 'and nothing is added or counted twice');
  await ownMenu(p, 'link'); await p.click('#ofound [data-v=sar]'); await p.fill('#ov', ''); await p.click('#ofound [data-x=value]'); ok(/enter an amount/i.test(await toast()), 'another currency asks what it counts for');
  await p.fill('#ov', '2250'); await p.press('#ov', 'Enter'); await p.waitForSelector('#oview');
  eq(await p.evaluate(() => [S.doc.entries.sar.owe, owingReport().find(r => r.name === 'Manoj').outstanding, S.doc.entries.sar.amount]), [{ id: mj, linked: true, value: 225000 }, 1775000, 10000], 'and keeps the entry as it was');
  await p.click('#toast button'); eq(await p.evaluate(() => S.doc.entries.sar.owe || null), null, 'undo removes the link');
  await p.click('#oview .mv:has-text("NEFT from MANOJ")'); await p.fill('#m-amount', '9000'); await save(); await p.waitForSelector('#oview'); eq(await p.evaluate(() => [S.doc.entries.s2.owe.linked, S.doc.entries.s2.amount]), [true, 900000], 'editing a linked payment keeps it linked');
  await p.click('#oview .mv:has-text("NEFT from MANOJ")'); await p.click('#omove [data-x=unlink]'); eq(await p.evaluate(() => [S.doc.entries.s2.owe || null, !S.doc.entries.s2.deleted, owingReport().find(r => r.name === 'Manoj').outstanding]), [null, true, 3000000], 'unlinking keeps the entry');
  await p.click('#oview [data-x=back]'); await p.fill('#m-amount', '1000'); await save(); await p.waitForSelector('#oview');
  const made = await p.evaluate(mj => live('entries').find(e => e.owe && e.owe.id === mj && !e.owe.linked).id, mj);
  await ownMenu(p, 'del'); ok(/removes its 1 entry/.test(await p.innerText('.dlg')) && /Linked entries stay/.test(await p.innerText('.dlg')), 'deleting says which go and which stay'); await p.click('.dlg [data-x=ok]');
  eq(await p.evaluate(id => [!!S.doc.entries[id].deleted, !S.doc.entries.s1.deleted, S.doc.entries.s1.owe || null, S.doc.entries.s1.amount], made), [true, true, null, 3000000], 'the added one goes; the linked one stays as it was');
  await p.click('#toast button'); eq(await p.evaluate(() => owingReport().find(r => r.name === 'Manoj').outstanding), 2900000, 'and undo brings all of it back');
  await p.evaluate(() => { location.hash = 'liabilities'; }); await p.click('[data-act=open-owing]:has-text("Phone EMI")'); await p.evaluate(() => put('entries', { id: 'debit', bookId: 'my-money', accountId: 'bank', type: 'expense', desc: 'ACH DEBIT', amount: 900000, paidBy: me().id, split: { [me().id]: 900000 }, method: 'equal', date: isoDay(Date.now()), cat: '🧾', note: '', createdAt: now() }));
  const paid = (await p.evaluate(item, 'Phone EMI')).paid;
  await ownMenu(p, 'link'); eq(await p.getAttribute('#ofound [data-x=pick]', 'data-v'), 'debit', 'for an instalment loan the matching amount comes first'); await p.click('#ofound [data-v=debit]'); await p.click('#ofound [data-x=linkticked]'); await p.waitForSelector('#oview');
  eq((await p.evaluate(item, 'Phone EMI')).paid, paid + 1, 'linking it pays the instalment'); await close();

  console.log('Reminders');
  eq(await p.evaluate(() => { Object.defineProperty(Notification, 'permission', { get: () => 'granted', configurable: true }); S.meta.notif = { on: true }; return alertCandidates().filter(x => x.key.startsWith('owe:')).map(x => x.title.replace(/\d+/, 'N')); }), ['Payment to Bike EMI overdue by N days'], 'overdue payments raise a notification');

  console.log('Deleting');
  const kept = await p.evaluate(books);
  await p.evaluate(() => { location.hash = 'liabilities'; }); await p.click('[data-act=open-owing]:has-text("Phone EMI")'); await ownMenu(p, 'del');
  ok(/also removes its 2 entries/.test(await p.innerText('.dlg')), 'it says the entries go too'); await p.click('.dlg [data-x=ok]');
  eq(await p.evaluate(() => [owingReport().some(r => r.name === 'Phone EMI'), accountBalances().bank]), [false, kept.bank - 10000000 + 900000], 'removed, and the bank balance goes back');
  await p.click('#toast button'); eq(await p.evaluate(books), kept, 'undo brings everything back');

  console.log('Backup, sync and older versions');
  await signIn(p); await backup(p);
  const other = (await dev(drive)).p; await signIn(other); await restore(other); await other.waitForFunction(() => owingList().length > 0);
  const snap = () => owingReport().map(r => [r.name, r.outstanding, r.given, r.due]).sort();
  eq(await other.evaluate(snap), await p.evaluate(snap), 'a second device sees the same people and amounts');
  eq(await p.evaluate(() => { const copy = sanitizeDoc(JSON.parse(JSON.stringify(S.doc))); return JSON.stringify(copy.accounts) === JSON.stringify(S.doc.accounts); }), true, 'a backup keeps every detail');
  eq(await p.evaluate(() => owingList().every(a => a.type === 'bank' && a.opening === 0)), true, 'stored with an ordinary type and no balance, so older versions keep them without counting them');
  eq(await p.evaluate(() => { const bad = (owing) => cleanRecord('accounts', 'x', { name: 'x', type: 'bank', currency: 'INR', owing }).owing;
    return [bad('yes'), bad({ side: '__proto__' }), bad({ side: 'lent', group: 'emi', due: '<b>', before: -5, note: 7 }), bad({ side: 'borrowed', group: 'emi', emi: { amount: 100, months: 99999, first: '2026-01-01' } }).emi.months]; }),
    [null, null, { side: 'lent', group: 'others', due: '', amount: 0, before: 0, note: '' }, 600].map((v, i) => i < 2 ? undefined : v), 'bad records from outside are repaired or dropped');
  eq(await p.evaluate(() => { const c = (owe, type = 'expense') => cleanRecord('entries', 'x', { bookId: 'my-money', type, amount: 1, owe }).owe; return [c({ id: '<x>' }), c('p'), c({ id: 'p', value: -4 }), c({ id: 'p' }, 'transfer'), c({ id: 'p', value: 7 })].map(x => x || null); }),
    [null, null, { id: 'p' }, null, { id: 'p', value: 7 }], 'links from outside are checked too');
  await p.evaluate(() => { setViewCurrency('INR'); });
  eq(await p.evaluate(() => { const lone = { ...S.doc, accounts: {}, entries: {} }; lone.accounts = { z: { id: 'z', name: 'Zed', type: 'bank', currency: 'USD', opening: 0, openingDate: '', createdAt: 1, updatedAt: 1, owing: { side: 'lent', group: 'friends', due: '', amount: 5000, before: 0, note: '' } } };
    const keep = S.doc; S.doc = sanitizeDoc(lone); const out = [currencies().includes('USD'), accountList().every(a => !a.owing), owingTotals('USD').lent]; S.doc = keep; return out; }), [true, true, 5000], 'a currency used only by a loan is still offered');

  console.log('Narrow phones');
  const n = (await dev(makeDrive(), { width: 320 })).p; await addIndicFonts(n); await n.evaluate(seed);
  await n.evaluate(() => put('entries', { id: 'abroad', bookId: 'my-money', accountId: 'riyal', type: 'expense', desc: 'A transfer with a very long statement description that goes on', amount: 123456789, paidBy: me().id, split: {}, method: 'equal', date: isoDay(Date.now()), cat: '🧾', note: '', createdAt: now() }));
  await n.evaluate(() => { const D = x => isoDay(Date.now() + x * 864e5), add = (id, name, owing, amount) => put('accounts', { id, name, type: 'bank', currency: 'INR', opening: 0, openingDate: D(-30), createdAt: now(), owing: { due: '', amount, before: 0, note: '', ...owing } });
    add('l', 'Priyadarshini Venkataraghavan', { side: 'lent', group: 'friends', due: D(-12) }, 12345678900);
    put('entries', { id: 'back', bookId: 'my-money', accountId: 'bank', type: 'income', desc: 'Returned by Priyadarshini Venkataraghavan', amount: 100000000, paidBy: me().id, split: {}, method: 'equal', date: D(0), cat: '💸', note: '', createdAt: now(), owe: { id: 'l' } });
    add('e', 'Loan for the new apartment', { side: 'borrowed', group: 'emi', emi: { amount: 123456700, months: 240, first: D(2) } }, 29629608000);
    add('s', 'Settled one', { side: 'lent', group: 'others', before: 100 }, 100); });
  const bad = [];
  for (const lang of ['en']) {
    await n.evaluate(l => { setLang(l); location.hash = 'assets'; route(); }, lang); await n.evaluate(() => document.fonts.ready);
    const check = async name => { await n.waitForTimeout(40); const r = await n.evaluate(layoutDetect); if (r.length) bad.push(`${lang}/${name}: ${r.join('; ')}`); };
    if (await n.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) bad.push(lang + '/money scrolls sideways');
    await n.click('main details summary'); if (await n.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) bad.push(lang + '/settled scrolls sideways');
    await n.evaluate(() => { location.hash = 'insights'; route(); }); await n.waitForTimeout(40); if (await n.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 || [...document.querySelectorAll('#month .mrow > span')].some(s => s.getBoundingClientRect().right > document.querySelector('#month').getBoundingClientRect().right + 1))) bad.push(lang + '/month overflows'); await n.evaluate(() => { location.hash = 'accounts'; route(); });
    for (const id of ['l', 'e']) {
      await n.evaluate(id => owingSheet(id), id); await check('view ' + id);
      await n.click('#oview [data-x=back]'); await check('pay ' + id); await n.click('.overlay [data-x=close]');
      await ownMenu(n, 'edit'); await check('edit ' + id); await n.evaluate(() => closeSheet());
      await n.evaluate(id => owingLink(id), id); await check('link ' + id); if (await n.$('#ofound [data-x=pick]')) { await n.evaluate(() => { const b = [...document.querySelectorAll('#ofound [data-x=pick]')].find(x => /SAR/.test(x.innerText)); b && b.click(); }); await check('link other currency ' + id); } await n.evaluate(() => closeSheet());
    }
    for (const side of ['lent', 'borrowed']) {
      await n.evaluate(s => owingForm(null, s), side); await check('add ' + side);
      if (side === 'borrowed') { await n.click('#o-groups [data-v=loan]'); await n.click('#o-instal [data-v="1"]'); await n.fill('#o-emiAmt', '1234567.89'); await n.fill('#o-months', '360'); await check('add emi'); await n.click('.overlay [data-x=acc][data-v=""]'); await check('add emi, no account'); }
      await n.evaluate(() => closeSheet());
    }
    if (lang !== 'en') { const left = await n.evaluate(() => { owingForm(null, 'borrowed'); const t = document.querySelector('.overlay').innerText; closeSheet(); return (t + document.querySelector('main').innerText).match(/\b(Lent|Borrowed|Friends|Family|Amount|Due date|Who|Save|Note)\b/g); }); if (left) bad.push(lang + ' English left: ' + left.join()); }
  }
  ok(!bad.length, '320px: the list and every form fit' + bad.map(x => '\n      ' + x).join(''));

  ok(devs.every(d => d.p.errors.length === 0), 'no JS errors ' + devs.flatMap(d => d.p.errors).join(' | '));
  ok(devs.every(d => d.p.dialogs.length === 0), 'no native dialogs');
  await b.close(); srv.close();
  console.log(failures.length ? `\nFAIL: ${failures.length} check(s) failed, ${pass} passed` : `\nOWING PASS (${pass} checks)`);
  process.exitCode = failures.length ? 1 : 0;
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
