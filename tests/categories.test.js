// Categories and icons: a longer list, a category named from what you type, a merchant remembered, and Other entries sorted in one go.
const { chromium } = require('playwright');
const assert = require('assert');
const { start } = require('./serve');
const { makeDrive, newDevice } = require('./harness');
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ✓', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [];
  const d = await newDevice(b, URL, makeDrive(), { width: 390, height: 800, ask: true }); devs.push(d); const p = d.p;
  await p.evaluate(() => { put('accounts', { id: 'bank', name: 'HDFC', type: 'bank', currency: 'INR', opening: 100000000, openingDate: '2026-01-01', createdAt: 1, updatedAt: 1 }); location.hash = ''; route(); });

  console.log('The list');
  ok(await p.evaluate(() => CATS.length >= 30 && INCOME_CATS.length >= 10), 'about thirty expense and ten income categories');
  eq(await p.evaluate(() => CATS.concat(INCOME_CATS).filter(([c]) => !EMOJI_ICONS[c]).map(([c]) => c)), [], 'every category has its own icon');
  eq(await p.evaluate(() => { const all = CATS.concat(INCOME_CATS).map(([c]) => c); return all.filter((c, i) => all.indexOf(c) !== i); }), ['🎁'], 'no two categories share a symbol (Gift is in both lists)');

  console.log('Guessing');
  const g = (t, ty = 'expense') => p.evaluate(([t, ty]) => { const r = guessCat(t, ty); return r ? r.cat : null; }, [t, ty]);
  eq([await g('Swiggy dinner'), await g('Petrol'), await g('Airtel recharge 599'), await g('NETFLIX'), await g('Uber to airport'), await g('LIC premium'), await g('Rent for March')], ['🍽️', '⛽', '📱', '🔁', '🚗', '🛡️', '🔑'], 'common names and words are known');
  eq([await g('Salary March', 'income'), await g('FD interest', 'income'), await g('Refund from Amazon', 'income')], ['💼', '🪙', '↩️'], 'income has its own words');
  eq([await g('Sri Balaji'), await g('ab'), await g('')], [null, null, null], 'an unknown name, or too little text, gives no guess');
  eq(await g('parent meeting'), null, 'a word inside another word does not match (rent in parent)');

  console.log('In the form');
  await p.evaluate(() => entrySheet(null, null, PERSONAL_ID)); await p.waitForSelector('#form');
  await p.fill('#ed', 'Uber to airport');
  eq(await p.evaluate(() => document.querySelector('[data-x=pickcat] b').innerText), 'Transport · Suggested', 'typing names the category, marked as suggested');
  eq(await p.evaluate(() => document.activeElement.id), 'ed', 'and typing carries on in the same box');
  await p.fill('#ed', 'Uber to airpor'); await p.fill('#ed', 'Zoom call');
  eq(await p.evaluate(() => document.querySelector('[data-x=pickcat] b').innerText), 'Other', 'changing the words changes the guess');
  await p.fill('#ed', 'Uber to airport'); await p.click('[data-x=pickcat]'); await p.click('.picker .cur-row[data-v="🍽️"]');
  await p.fill('#ed', 'Starbucks coffee');
  eq(await p.evaluate(() => document.querySelector('[data-x=pickcat] b').innerText), 'Food', 'a category you chose is not changed by a guess');
  await p.evaluate(() => closeSheet());

  console.log('Asking once, and remembering');
  await p.evaluate(() => entrySheet(null, null, PERSONAL_ID)); await p.waitForSelector('#form');
  await p.fill('#ed', 'Sri Balaji'); await p.fill('#ea', '450'); await p.click('[data-x=save]');
  await p.waitForSelector('.picker'); eq(await p.evaluate(() => document.querySelector('.picker h2').innerText), 'What for?', 'an unknown place is asked about, once');
  await p.click('.picker .cur-row[data-v="🍽️"]'); await p.waitForFunction(() => !document.querySelector('#form'));
  eq(await p.evaluate(() => live('entries').find(e => e.desc === 'Sri Balaji').cat), '🍽️', 'the answer is the category');
  await p.evaluate(() => entrySheet(null, null, PERSONAL_ID)); await p.waitForSelector('#form');
  await p.fill('#ed', 'sri balaji tiffin');
  eq(await p.evaluate(() => document.querySelector('[data-x=pickcat] b').innerText), 'Food · Suggested', 'the place is remembered, whatever follows its name');
  await p.fill('#ea', '60'); await p.click('[data-x=save]'); await p.waitForTimeout(300);
  ok(!(await p.$('.picker')), 'a remembered place is not asked about again');
  await p.evaluate(() => entrySheet(null, null, PERSONAL_ID)); await p.waitForSelector('#form');
  await p.fill('#ed', 'Mystery shop'); await p.fill('#ea', '10'); await p.click('[data-x=save]'); await p.waitForSelector('.picker'); await p.click('.picker [data-x=x]');
  await p.waitForFunction(() => !document.querySelector('#form'));
  eq(await p.evaluate(() => live('entries').find(e => e.desc === 'Mystery shop').cat), '🧾', 'closing the question keeps Other');
  eq(await p.evaluate(() => Object.keys(S.doc.prefs).filter(k => k.startsWith('cat:')).length), 1, 'only the answered place is kept');

  console.log('Sorting what is marked Other');
  await p.evaluate(() => { const M = me().id, e = (id, desc, type = 'expense') => put('entries', { id, bookId: 'my-money', accountId: 'bank', type, desc, amount: 10000, paidBy: M, split: type === 'income' ? {} : { [M]: 10000 }, method: 'equal', date: isoDay(Date.now()), cat: type === 'income' ? '➕' : '🧾', note: '', createdAt: now() });
    e('s1', 'STARBUCKS MG ROAD'); e('s2', 'Zoom call'); e('s3', 'Cashback credit', 'income'); });
  eq(await p.evaluate(() => uncategorised().map(x => x.e.id).sort()), ['s1', 's3'], 'only the ones a guess can name');
  await p.evaluate(() => { location.hash = 'settings/common'; route(); }); await p.waitForSelector('[data-act=set-sortcats]'); await p.click('[data-act=set-sortcats]');
  eq(await p.evaluate(() => ['s1', 's2', 's3'].map(id => S.doc.entries[id].cat)), ['☕', '🧾', '🏷️'], 'they are sorted, and the rest left alone');
  await p.click('#toast button'); eq(await p.evaluate(() => ['s1', 's3'].map(id => S.doc.entries[id].cat)), ['🧾', '➕'], 'Undo puts them back');
  eq(devs.flatMap(x => x.p.errors), [], 'no page errors');
  await b.close(); srv.close(); console.log(`\nPASS (${pass})`);
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
