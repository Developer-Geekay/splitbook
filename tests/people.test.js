// Transfers with friends and family: money moved to or from a person for safekeeping. Not spending, not a loan.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { makeDrive, newDevice, layoutDetect, more, pick } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [];
  const { p } = await (async () => { const d = await newDevice(b, URL, makeDrive()); devs.push(d); return d; })();
  await p.evaluate(() => { put('accounts', { id: 'bank', name: 'HDFC NRE', type: 'bank', currency: 'INR', opening: 10000000, openingDate: '', createdAt: now() }); setViewCurrency('INR'); });
  const bal = () => p.evaluate(() => balanceOf('INR'));
  const add = async (dir, amount, who) => {
    await p.evaluate(() => { location.hash = ''; }); await p.waitForSelector('.nav .fab'); await p.click('.nav .fab'); await p.waitForSelector('#form');
    await p.click('[data-x=type][data-v=transfer]'); await p.click('[data-x=tkind][data-v=person]');
    if (dir === 'in') await p.click('[data-x=tdir][data-v=in]');
    await p.fill('#ea', amount);
    if (who === 'new') { await p.click('[data-x=pickperson]'); await p.click('.layer .picker [data-v="__new"]'); await p.fill('#npn', 'Dilip'); await p.click('[data-g=family]'); await p.click('.layer [data-x=ok]'); }
    else await pick(p, 'pickperson', who);
    await p.click('[data-x=save]'); await p.waitForSelector('#form', { state: 'detached' });
  };

  console.log('Adding a transfer to a person');
  await p.evaluate(() => { location.hash = ''; }); await p.waitForSelector('.nav .fab'); await p.click('.nav .fab'); await p.waitForSelector('#form');
  await p.click('[data-x=type][data-v=transfer]');
  ok(await p.isVisible('[data-x=tkind][data-v=own].on') && await p.isVisible('[data-x=tkind][data-v=person]'), 'Transfer offers My accounts and Friends & family');
  await p.click('[data-x=tkind][data-v=person]');
  ok(await p.isVisible('[data-x=tdir][data-v=out].on') && await p.isVisible('[data-x=pickperson]') && await p.isVisible('[data-x=pickpurpose]') && !(await p.$('[data-x=picktoacc]')), 'direction, person and purpose appear; no second account');
  await p.fill('#ea', '50000'); await p.click('[data-x=save]');
  ok(/Choose a person/i.test(await p.innerText('#toast')), 'saving without a person asks to choose one');
  await p.click('[data-x=pickperson]'); await p.click('.layer .picker [data-v="__new"]'); await p.fill('#npn', 'Dilip'); await p.click('[data-g=family]'); await p.click('.layer [data-x=ok]');
  ok(/Dilip/.test(await p.innerText('[data-x=pickperson]')), 'a new person can be added on the spot and is chosen');
  await p.click('[data-x=save]'); await p.waitForSelector('#form', { state: 'detached' });
  const e1 = await p.evaluate(() => live('entries').find(e => e.with));
  const dil = await p.evaluate(() => live('people').find(x => x.name === 'Dilip'));
  ok(e1 && e1.type === 'transfer' && e1.dir === 'out' && e1.purpose === 'backup' && e1.amount === 5000000 && e1.with === dil.id && dil.group === 'family' && !e1.toAccountId, 'stored as a transfer to the person (backup), the person is in Family');
  eq(await bal(), 5000000, 'the account balance goes down');
  eq(await p.evaluate(() => heldWith().tot), { INR: 5000000 }, 'the amount is held with others');
  eq(await p.evaluate(() => costRows('INR').filter(r => r.e.with).length), 0, 'it is not spending');
  eq(await p.evaluate(() => live('entries').filter(e => e.type === 'income').length), 0, 'and not income');

  console.log('Money back from the person');
  await add('in', '20000', dil.id);
  eq(await bal(), 7000000, 'receiving raises the balance');
  eq(await p.evaluate(() => heldWith().tot), { INR: 3000000 }, 'what is held with them goes down');

  console.log('Net worth and the Money screen');
  await p.evaluate(() => { location.hash = 'accounts'; }); await p.evaluate(() => { location.hash = 'insights'; }); await p.waitForSelector('.hero');
  const worth = await p.innerText('main'); ok(/Held with friends and family/.test(worth) && /30,000/.test(worth), 'money held is counted in net worth, with its own line');
  eq(await p.evaluate(() => { const c = 'INR'; return balanceOf(c) + heldWith().tot[c]; }), 10000000, 'accounts plus held equals what you started with');
  await p.evaluate(() => { location.hash = 'people'; }); await p.waitForSelector('.prow'); const sec = await p.innerText('main'); ok(/Dilip/.test(sec) && /family/i.test(sec) && /2 transfers/.test(sec) && /30,000/.test(sec), 'Friends & family lists the person with what is held and the transfer count');

  console.log('Filtering by person');
  await p.click('[data-act=open-person]'); await p.waitForSelector('.person-card');
  const card = await p.innerText('.person-card'); ok(/Sent/.test(card) && /50,000/.test(card) && /Received back/.test(card) && /20,000/.test(card) && /Held with them/.test(card) && /30,000/.test(card), 'the list opens for that person with sent, received back and held');
  eq(await p.$$eval('main .tx', r => r.length), 2, 'only that person’s two transfers are listed');
  ok(/↔ Dilip/.test(await p.innerText('[data-act=clear-with]')), 'a tag shows who the list is filtered to');
  ok((await p.innerText('main .tx')).includes('Dilip'), 'each row names the person');
  await p.click('[data-act=clear-with]'); await p.waitForFunction(() => !document.querySelector('.person-card'));
  await p.click('[data-act=filter]'); await p.click('[data-x=fpick][data-v=who]'); await p.click('[data-x=fwith]:has-text("Dilip")'); await p.click('#flt [data-x=fapply]'); await p.waitForSelector('.person-card'); ok(true, 'the Filter sheet has a With row too');
  await p.click('.nav [data-v=home]'); await p.click('.nav [data-v=transactions]'); await p.waitForSelector('main .tx');
  ok(!(await p.$('.person-card')), 'the filter is cleared when you move to another screen');

  console.log('Editing, and other kinds of transfer are untouched');
  await p.click('main .tx >> nth=0'); await p.waitForSelector('#form');
  ok(await p.isVisible('[data-x=tkind][data-v=person].on'), 'editing opens on Friends & family');
  await (await more(p), p).fill('#en', 'back after the visa run'); await p.click('[data-x=save]'); await p.waitForSelector('#form', { state: 'detached' });
  ok(await p.evaluate(() => live('entries').filter(e => e.with).some(e => e.note === 'back after the visa run')), 'the note is saved on the entry');
  await p.evaluate(() => { put('accounts', { id: 'cash', name: 'Cash', type: 'cash', currency: 'INR', opening: 0, openingDate: '', createdAt: now() }); });
  await p.click('.nav .fab'); await p.click('[data-x=type][data-v=transfer]'); await p.fill('#ea', '1000'); await pick(p, 'picktoacc', 'cash'); await p.click('[data-x=save]'); await p.waitForSelector('#form', { state: 'detached' });
  ok(await p.evaluate(() => live('entries').some(e => e.type === 'transfer' && e.toAccountId === 'cash' && !e.with)), 'a transfer between my own accounts still works');
  eq(await p.evaluate(() => heldWith().tot), { INR: 3000000 }, 'and does not change what is held');

  console.log('Survives a save and reload of the data file');
  const round = await p.evaluate(() => { const d = sanitizeDoc(JSON.parse(JSON.stringify(S.doc))); const e = Object.values(d.entries).find(x => x.with); const pr = Object.values(d.people).find(x => x.group); return [e.dir, e.purpose, !!e.with, pr && pr.group]; });
  eq(round, ['out', 'backup', true, 'family'], 'person, direction, purpose and group survive sanitising');

  console.log('Small screens');
  await p.setViewportSize({ width: 320, height: 700 }); await p.evaluate(() => { location.hash = ''; }); await p.waitForSelector('.nav .fab'); await p.click('.nav .fab'); await p.click('[data-x=type][data-v=transfer]'); await p.click('[data-x=tkind][data-v=person]');
  const lay = await p.evaluate(layoutDetect); ok(!lay.length, '320px: the form fits ' + lay.join('; '));
  await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(150);
  const fit = await p.evaluate(() => { const r = document.querySelector('.overlay .sheet').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; });
  ok(fit, '1280px: the dialog fits the screen');
  ok(devs.every(d => d.p.errors.length === 0), 'no JS errors ' + devs.flatMap(d => d.p.errors).join(' | '));
  await b.close(); srv.close();
  console.log(failures.length ? `\nFAIL: ${failures.length} check(s) failed, ${pass} passed` : `\nPEOPLE PASS (${pass} checks)`);
  process.exitCode = failures.length ? 1 : 0;
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
