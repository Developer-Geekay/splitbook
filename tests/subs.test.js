// Subscriptions: a register that never counts money twice, with schedules, linked payments, closure history and reminders.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { backup, restore, makeDrive, newDevice, signIn, layoutDetect, addIndicFonts } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

function seed() {
  const acc = (id, name, type, currency, opening) => put('accounts', { id, name, type, currency, opening, openingDate: '', createdAt: now() });
  acc('bank', 'My bank', 'bank', 'INR', 10000000); acc('card', 'My card', 'card', 'INR', 0);
  const M = me().id, D = n => isoDay(Date.now() - n * 864e5);
  const e = (id, accountId, amount, desc, days) => put('entries', { id, bookId: 'my-money', accountId, type: 'expense', desc, amount, paidBy: M, split: { [M]: amount }, method: 'equal', date: D(days), cat: '🧾', note: '', createdAt: now() });
  e('n3', 'card', 64900, 'POS NETFLIX.COM', 62); e('n2', 'card', 64900, 'POS NETFLIX.COM', 32); e('n1', 'card', 64900, 'POS NETFLIX.COM', 2);
  e('lunch', 'bank', 25000, 'Lunch', 1); e('gym', 'bank', 150000, 'Fitness club', 3);
  setViewCurrency('INR');
}
const money = () => ({ n: live('entries').length, bank: accountBalances().bank, card: accountBalances().card, out: sumBy(costRows('INR'), r => r.cost) });
const sub = name => { const r = subReport().find(x => x.s.name === name); return r && { state: r.state, next: r.next, paid: r.paid.map(e => e.id), total: r.total, every: r.s.every, unit: r.s.unit, amount: r.s.amount, closed: r.s.closedOn, history: r.s.history.map(h => h.type + (h.note ? ':' + h.note : '')) }; };

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [];
  const dev = async (drive = makeDrive(), o = {}) => { const d = await newDevice(b, URL, drive, o); devs.push(d); return d; };
  const drive = makeDrive(), { p } = await dev(drive);
  await p.evaluate(seed);
  const day = n => p.evaluate(n => isoDay(Date.now() + n * 864e5), n);
  const save = () => p.click('.overlay [data-x=save]'), close = () => p.click('.overlay [data-x=close]'), toast = () => p.innerText('#toast');

  console.log('Schedules');
  eq(await p.evaluate(() => { const s = (unit, every, next) => ({ unit, every, next, closedOn: '' });
    return [subNext(s('month', 1, '2026-01-31'), ''), subNext(s('month', 1, '2026-01-31'), '2026-01-31'), subNext(s('month', 1, '2026-01-31'), '2026-02-28'),
      subNext(s('month', 3, '2026-01-05'), '2026-04-09'), subNext(s('month', 6, '2026-06-30'), '2025-12-30'), subNext(s('year', 1, '2026-03-05'), '2027-03-04'),
      subNext(s('week', 2, '2026-01-01'), '2026-01-15'), subNext(s('', 1, ''), '2026-01-15'), subNext({ ...s('month', 1, '2026-01-31'), closedOn: '2026-02-01' }, '')]; }),
    ['2026-01-31', '2026-02-28', '2026-03-31', '2026-07-05', '2026-06-30', '2028-03-05', '2026-01-29', '', ''], 'the next date follows the schedule and the latest payment: month ends, late and early payments, weeks, closed');

  console.log('Adding one');
  const start0 = await p.evaluate(money);
  await p.evaluate(() => { location.hash = 'subscriptions'; }); await p.click('[data-act=add-sub]');
  await save(); ok(/enter a name/i.test(await toast()), 'a name is needed');
  await p.fill('#s-name', 'Netflix'); await p.fill('#s-amount', '649'); await p.fill('#s-every', '0'); await save(); ok(/1 to 120/.test(await toast()), 'and a sensible frequency');
  await p.fill('#s-every', '1'); await p.fill('#s-next', await day(28)); await p.click('#sform [data-x=remind][data-v="7"]'); await p.click('#sform [data-x=acc][data-v=card]'); await p.fill('#s-match', 'netflix'); await save();
  await p.waitForSelector('#sview');
  eq(await p.evaluate(money), start0, 'adding a subscription records no money at all');
  eq(await p.evaluate(sub, 'Netflix').then(s => [s.state, s.next, s.paid.length]), ['ok', await day(28), 0], 'no payment is linked yet');

  console.log('Linking what is already recorded');
  ok(/Possible payments · 3/i.test(await p.innerText('#sview')), 'the three card charges are found by their statement text');
  eq(await p.$$eval('#sview [data-x=linkall]', e => e.length), 0, 'there is no button that links them all at once');
  for (const n of ['n1', 'n2', 'n3']) await p.click(`#found [data-x=link][data-v=${n}]`);
  eq(await p.evaluate(sub, 'Netflix').then(s => [s.paid, s.total]), [['n1', 'n2', 'n3'], 194700], 'each is linked on its own');
  eq(await p.evaluate(money), start0, 'and still counted only once');
  await p.click('#toast button'); eq((await p.evaluate(sub, 'Netflix')).paid, ['n1', 'n2'], 'the last link can be undone');
  await p.click('#found [data-x=link][data-v=n3]'); await p.click('#paid [data-x=unlink][data-v=n3]'); eq((await p.evaluate(sub, 'Netflix')).paid, ['n1', 'n2'], 'or one unlinked');
  await p.click('#found [data-x=link][data-v=n3]'); eq((await p.evaluate(sub, 'Netflix')).paid.length, 3, 'and linked again');
  await p.click('#paid [data-x=entry][data-v=n2]'); await p.fill('#ed', 'Netflix April'); await p.click('#savebtn'); eq(await p.evaluate(() => [S.doc.entries.n2.desc, S.doc.entries.n2.sub === subList()[0].id]), ['Netflix April', true], 'editing a payment keeps its link');
  await p.evaluate(() => { location.hash = 'transactions'; }); await p.waitForSelector('.tx');
  ok(/Subscriptions · My card/.test(await p.innerText('.tx:has-text("Netflix April")')), 'transactions show the group and the account');

  eq(await p.evaluate(() => { const M = me().id, add = (id, desc, amount) => put('entries', { id, bookId: 'my-money', accountId: 'bank', type: 'expense', desc, amount, paidBy: M, split: { [M]: amount }, method: 'equal', date: isoDay(Date.now()), cat: '🧾', note: '', createdAt: now() });
    add('tv', 'NETFLIX gift card', 500000); const named = subMatches({ name: 'Netflix', match: '', amount: 64900, currency: 'INR' }).length, texted = subMatches({ name: 'x', match: 'netflix', amount: 64900, currency: 'INR' }).length, any = subMatches({ name: 'x', match: 'netflix', amount: 0, currency: 'INR' }).length; del('entries', 'tv'); return [named, texted, any]; }), [0, 0, 1], 'a very different amount is not suggested, unless the amount varies');

  console.log('Due, paid, skipped');
  await p.evaluate(() => { location.hash = 'subscriptions'; }); await p.click('[data-act=add-sub]');
  await p.fill('#s-name', 'Fitness club'); await p.fill('#s-amount', '1500'); await p.fill('#s-next', await day(-3)); await save(); await p.waitForSelector('#sview');
  eq(await p.evaluate(sub, 'Fitness club').then(s => [s.state, s.next]), ['overdue', await day(-3)], 'a passed date with no linked payment is overdue');
  await p.click('#sview [data-x=pay]'); eq(await p.$$eval('#choices [data-x=pick]', e => e.map(x => x.dataset.v)), ['gym'], 'the matching expense is offered first');
  await p.click('#choices [data-v=gym]'); await p.waitForSelector('#sview');
  eq(await p.evaluate(sub, 'Fitness club').then(s => [s.state, s.paid]), ['ok', ['gym']], 'choosing it marks this period paid');
  eq(await p.evaluate(money), start0, 'without adding anything');
  await p.click('#toast button'); eq((await p.evaluate(sub, 'Fitness club')).state, 'overdue', 'undo unlinks it');
  await p.click('#sview [data-x=pay]'); await p.fill('#p-amount', ''); await p.click('#spay [data-x=add]'); ok(/enter an amount/i.test(await toast()), 'adding needs an amount');
  await p.fill('#p-amount', '1600'); await p.click('#spay [data-x=acc][data-v=bank]'); await p.click('#spay [data-x=add]'); await p.waitForSelector('#sview');
  eq(await p.evaluate(money), { n: start0.n + 1, bank: start0.bank - 160000, card: start0.card, out: start0.out + 160000 }, 'or the expense is added once, from the account chosen');
  await p.click('#toast button'); eq(await p.evaluate(money), start0, 'and can be undone');
  const before = (await p.evaluate(sub, 'Fitness club')).next;
  await p.click('#sview [data-x=skip]'); eq((await p.evaluate(sub, 'Fitness club')).next, await p.evaluate(d => addMonthsTo(d, 1), before), 'a period can be skipped');
  await p.click('#toast button'); eq((await p.evaluate(sub, 'Fitness club')).next, before, 'and the skip undone');
  await close();

  console.log('Reminders');
  await p.evaluate(() => { location.hash = 'subscriptions'; }); await p.waitForSelector('.sec-row h2');
  ok(/Fitness club/.test(await p.innerText('main')) && /Overdue by 3 days/.test(await p.innerText('main')), 'the Money screen lists what is due');
  await p.evaluate(() => { location.hash = 'notifications'; }); await p.waitForSelector('[data-act=notif-item]:has-text("Fitness club")'); ok(/Overdue 3d/.test(await p.innerText('main')), 'Notifications lists it');
  await p.click('[data-act=notif-item]:has-text("Fitness club")'); await p.click('.sheet [data-x=go]'); await p.waitForSelector('#sview'); ok(true, 'and opens it'); await close();
  eq(await p.evaluate(() => { Object.defineProperty(Notification, 'permission', { get: () => 'granted', configurable: true }); S.meta.notif = { on: true }; return alertCandidates().filter(x => x.key.startsWith('sub:')).map(x => [x.title, x.key.split(':').pop()]); }),
    [['Fitness club payment overdue by 3 days', 'late0']], 'an overdue one raises a notification');
  eq(await p.evaluate(() => { const s = subList().find(x => x.name === 'Netflix'), keys = [], due = subReport().find(r => r.id === s.id).next;
    for (const n of [-8, -7, -2, 0, 1, 7, 8, 15]) { const at = plusDays(due, n); const r = subReport(at).find(x => x.id === s.id); keys.push(r.state === 'overdue' ? 'late' + Math.floor((-r.daysLeft - 1) / 7) : r.state === 'due' ? (r.daysLeft ? 'soon' : 'today') : r.state); } return keys; }),
    ['ok', 'soon', 'soon', 'today', 'late0', 'late0', 'late1', 'late2'], 'once when due soon, on the day, then weekly while unpaid');
  eq(await p.evaluate(() => { S.meta.notif = { on: true, bills: false }; return alertCandidates().filter(x => x.key.startsWith('sub:')).length; }), 0, 'the Bills switch turns them off');

  console.log('Closing and reopening');
  await p.evaluate(() => { location.hash = 'subscriptions'; }); await p.waitForSelector('#subcost');
  eq(await p.evaluate(() => [...document.querySelectorAll('main .sec-row h2')].map(h => h.textContent.trim())), ['Due 1', 'Active 1'], 'due and active are listed apart');
  ok(/₹2,149\.00\/mo/.test(await p.innerText('#subcost')) && /₹25,788\.00 a year/.test(await p.innerText('#subcost')), 'with what they cost a month and a year');
  await p.click('[data-act=open-sub]:has-text("Fitness club")'); await p.click('#sview [data-x=stop]'); await p.fill('#t-note', 'Moved away'); await save(); await p.waitForSelector('#sview');
  eq(await p.evaluate(sub, 'Fitness club').then(s => [s.state, s.closed, s.next, s.history]), ['closed', await day(0), '', ['closed:Moved away']], 'closed with its date and reason');
  ok(/Moved away/.test(await p.innerText('#events')) && !(await p.$('#sview [data-x=pay]')), 'the history shows it, and nothing more is due');
  await close(); ok(/Closed 1/.test(await p.innerText('main')) && /Moved away/.test(await p.innerText('main')), 'it is kept under Closed');
  eq(await p.evaluate(() => [subUrgent().length, subCosts(subReport())[0][1]]), [0, 64900], 'no reminder, and no longer part of the cost');
  await p.click('[data-act=open-sub]:has-text("Fitness club")'); await p.click('#sview [data-x=reopen]'); await p.fill('#t-on', await day(10)); await save(); await p.waitForSelector('#sview');
  eq(await p.evaluate(sub, 'Fitness club').then(s => [s.state, s.next, s.history]), ['ok', await day(10), ['closed:Moved away', 'reopened']], 'reopened with a new date, keeping the history');

  console.log('Changing and deleting');
  await p.click('#sview [data-x=edit]'); await p.fill('#s-name', 'Gym'); await save(); await p.waitForSelector('#sview'); eq((await p.evaluate(sub, 'Gym')).next, await day(10), 'renaming keeps the schedule');
  await p.click('#sview [data-x=edit]'); await p.click('#units [data-v=""]'); await save(); await p.waitForSelector('#sview'); eq(await p.evaluate(sub, 'Gym').then(s => [s.state, s.next]), ['open', ''], 'one with no fixed date is never due'); await close();
  await p.click('[data-act=open-sub]:has-text("Netflix")'); await p.click('#sview [data-x=del]'); ok(/payments stay in your spending/i.test(await p.innerText('.dlg')), 'deleting says what stays'); await p.click('.dlg [data-x=ok]');
  eq(await p.evaluate(() => [subList().map(s => s.name), live('entries').filter(e => subOf(e)).length, live('entries').length].flat()), ['Gym', 0, start0.n], 'payments remain as ordinary expenses');
  await p.click('#toast button'); eq((await p.evaluate(sub, 'Netflix')).paid.length, 3, 'undo restores it with its payments');
  await p.evaluate(() => { location.hash = 'accounts'; }); await p.waitForSelector('[data-act=add-account]'); ok(true, 'Accounts still opens');

  console.log('Month by month');
  await p.evaluate(() => { location.hash = 'insights'; }); await p.waitForSelector('#month');
  eq(await p.evaluate(() => { const g = monthBreakdown(S.doc.entries.n1.date.slice(0, 7), 'INR').exp.find(x => x.name === 'Subscriptions'); return [g.rows[0].name, g.rows[0].accounts.map(a => a[0])]; }), ['Netflix', ['My card']], 'linked payments are grouped under Subscriptions');

  console.log('Backup, sync and bad data');
  await signIn(p); await backup(p);
  const other = (await dev(drive)).p; await signIn(other); await restore(other); await other.waitForFunction(() => subList().length === 2);
  const snap = () => subReport().map(r => [r.s.name, r.state, r.next, r.paid.length, r.s.history.length]).sort();
  eq(await other.evaluate(snap), await p.evaluate(snap), 'a second device sees the same subscriptions, payments and history');
  eq(await p.evaluate(() => JSON.stringify(sanitizeDoc(JSON.parse(JSON.stringify(S.doc))).subs) === JSON.stringify(S.doc.subs)), true, 'a backup keeps every detail');
  eq(await p.evaluate(() => { const c = cleanRecord('subs', 'x', { name: 7, amount: -5, unit: 'day', every: 900, next: 'soon', remind: -1, accountId: '<a>', history: [{ on: 'x' }, { type: '<b>', on: '2026-01-01', note: 5 }, null] });
    const e = (sub, type = 'expense') => cleanRecord('entries', 'y', { bookId: 'my-money', type, amount: 1, sub }).sub || null; return [c.name, c.amount, c.unit, c.every, c.next, c.remind, c.accountId, c.history, e('<x>'), e('ok', 'income'), e('ok')]; }),
    ['?', 0, '', 120, '', 0, '', [{ type: 'reopened', on: '2026-01-01', note: '' }], null, null, 'ok'], 'bad records from outside are repaired');
  eq(await p.evaluate(() => { const d = sanitizeDoc({ people: {}, books: {}, entries: {} }); return Object.keys(mergeDocs(S.doc, d).doc.subs).length; }), 2, 'a file from an older version does not remove them');

  console.log('Narrow phones');
  const n = (await dev(makeDrive(), { width: 320 })).p; await addIndicFonts(n); await n.evaluate(seed);
  await n.evaluate(() => { const D = x => isoDay(Date.now() + x * 864e5), add = (id, o) => put('subs', { id, name: 'A very long subscription name for the family plan', currency: 'INR', amount: 123456789, unit: 'month', every: 18, next: D(-40), remind: 3, accountId: 'bank', match: 'netflix', note: '', closedOn: '', history: [], createdAt: now(), ...o });
    add('s1'); add('s2', { amount: 0, unit: '', next: '' }); add('s3', { closedOn: D(-3), history: [{ type: 'closed', on: D(-3), note: 'No longer needed since we moved to another city' }] }); put('entries', { ...S.doc.entries.n1, sub: 's1' }); });
  const bad = [];
  for (const lang of ['en']) {
    await n.evaluate(l => setLang(l), lang);
    for (const hash of ['', 'accounts', 'subscriptions']) { await n.evaluate(h => { location.hash = h; route(); }, hash); await n.evaluate(() => document.fonts.ready); await n.waitForTimeout(60); if (await n.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) bad.push(`${lang}/${hash || 'home'} scrolls sideways`); }
    const check = async name => { await n.waitForTimeout(40); const r = await n.evaluate(layoutDetect); if (r.length) bad.push(`${lang}/${name}: ${r.join('; ')}`); };
    for (const id of ['s1', 's3']) { await n.evaluate(id => subSheet(id), id); await check('view ' + id); await n.evaluate(() => closeSheet()); }
    await n.evaluate(() => subPay('s1')); await check('pay'); await n.evaluate(() => { closeSheet(); subForm(); }); await check('add'); await n.evaluate(() => { closeSheet(); subForm('s1'); }); await check('edit');
    await n.evaluate(() => { closeSheet(); subTurn('s1', true); }); await check('close'); await n.evaluate(() => { closeSheet(); subTurn('s3', false); }); await check('reopen'); await n.evaluate(() => closeSheet());
  }
  ok(!bad.length, '320px: screens and forms fit' + bad.map(x => '\n      ' + x).join(''));

  ok(devs.every(d => d.p.errors.length === 0), 'no JS errors ' + devs.flatMap(d => d.p.errors).join(' | '));
  ok(devs.every(d => d.p.dialogs.length === 0), 'no native dialogs');
  await b.close(); srv.close();
  console.log(failures.length ? `\nFAIL: ${failures.length} check(s) failed, ${pass} passed` : `\nSUBS PASS (${pass} checks)`);
  process.exitCode = failures.length ? 1 : 0;
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
