// The More tab (Insights, Friends & family, Appearance, Notifications) and the Friends & family screen.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { openSettings, makeDrive, newDevice, layoutDetect, pick, signIn } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);
const home = async p => { await p.evaluate(() => { location.hash = ''; }); await p.waitForSelector('.nav [data-v=home].on'); };

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [];
  const dev = async o => { const d = await newDevice(b, URL, makeDrive(), o); devs.push(d); return d; };
  const { p } = await dev({ width: 390, height: 844 });

  console.log('The bottom bar on a phone');
  eq(await p.$$eval('.dock .nav-i', e => e.filter(x => x.offsetParent).map(x => x.querySelector('span').textContent)), ['Home', 'Transactions', 'Insights', 'More'], 'Home, Transactions, Insights and More');
  ok(await p.$$eval('.dock .nav-i', e => e.filter(x => x.offsetParent).every(x => { const s = x.querySelector('span'); return s.scrollWidth <= s.clientWidth && s.getBoundingClientRect().width <= x.getBoundingClientRect().width; })), 'every label fits inside its button');
  for (const w of [320, 360]) { await p.setViewportSize({ width: w, height: 700 }); ok(await p.$$eval('.dock .nav-i', e => e.filter(x => x.offsetParent).every(x => { const s = x.querySelector('span'); return s.scrollWidth <= s.clientWidth + 1; })), `${w}px: labels still fit`); }
  await p.setViewportSize({ width: 390, height: 844 });

  console.log('The More menu');
  await p.click('.dock [data-act=more]'); await p.waitForSelector('.more-list');
  eq(await p.$$eval('.more-list .cur-row b', e => e.map(x => x.textContent)), ['Budget', 'Accounts', 'Assets', 'Liabilities', 'Subscriptions', 'Friends & family', 'Guide', 'Settings'], 'Budget, Accounts, Assets, Liabilities, Subscriptions, Friends & family, Guide and Settings (Notifications is the bell on every screen)');
  eq(await p.evaluate(layoutDetect), [], 'the menu fits the screen');
  await p.click('.more-list [data-x=assets]'); await p.waitForSelector('.dock .nav-m.on');
  ok(await p.evaluate(() => location.hash === '#assets' && document.querySelector('.dock .nav-m').classList.contains('on')), 'Assets opens, and More stays highlighted');
  await p.click('.dock [data-act=more]'); await p.click('.more-list [data-x=people]'); await p.waitForFunction(() => location.hash === '#people' && /no one yet/i.test(document.querySelector('main').innerText));
  ok((await p.$$('[data-act=add-person]')).length >= 1 && /no one yet/i.test(await p.innerText('main')) && await p.evaluate(() => location.hash === '#people' && document.querySelector('.dock .nav-m').classList.contains('on')), 'Friends & family opens with an invitation to add someone');
  await home(p);

  console.log('Settings and Notifications are pages');
  await p.click('.dock [data-act=more]'); await p.click('.more-list [data-x=settings]'); await p.waitForSelector('.settings .fold.open');
  ok(await p.evaluate(() => location.hash === '#settings' && document.querySelector('.dock .nav-m').classList.contains('on')), 'Settings opens as a page from More, and More stays highlighted');
  await p.click('.fold-h[data-v=appearance]'); await p.waitForSelector('[data-act=set-theme]');
  await p.click('[data-act=set-accent][data-v=teal]'); eq(await p.evaluate(() => S.meta.accent), 'teal', 'Appearance changes the accent colour');
  await p.click('[data-act=set-theme][data-v=dark]'); eq(await p.evaluate(() => [document.documentElement.dataset.theme, S.meta.theme]), ['dark', 'dark'], 'a chosen theme is applied at once');
  await p.click('[data-act=set-theme][data-v=system]'); eq(await p.evaluate(() => document.documentElement.dataset.theme || null), null, 'System follows the device again');
  await p.click('.fold-h[data-v=notifications]'); await p.waitForSelector('[data-act=set-n-on]');
  ok(await p.isVisible('[data-act=set-n-bills]') && !(await p.$('[data-act=set-accent]')), 'Notifications has its own switches, and only one section is open at a time');
  await p.click('.top .bell'); await p.waitForFunction(() => location.hash === '#notifications'); ok(true, 'the bell opens the Notifications page'); await p.waitForFunction(() => document.querySelector('.top h1') && document.querySelector('.top h1').textContent === 'Notifications'); ok(!(await p.$('.top .bell')), 'which has no bell of its own');
  await p.evaluate(() => { location.hash = ''; });
  ok(!(await p.$('.top [data-act=settings]')), 'and there is no gear: Settings lives in More and in the rail');

  console.log('Friends & family screen');
  await p.evaluate(() => { location.hash = 'people'; }); await p.waitForSelector('[data-act=add-person]');
  await p.click('[data-act=add-person]'); await p.waitForSelector('#pn');
  await p.click('.sheet [data-x=psave]'); ok(/Enter a name/i.test(await p.innerText('#toast')), 'a name is needed');
  await p.fill('#pn', 'Dilip'); await p.click('[data-x=pgroup][data-v=family]'); await p.click('.sheet [data-x=psave]'); await p.waitForSelector('.prow');
  eq(await p.evaluate(() => live('people').filter(x => !x.isMe).map(x => [x.name, x.group])), [['Dilip', 'family']], 'the person is saved in Family');
  ok(/Family/i.test(await p.innerText('main')) && /Dilip/.test(await p.innerText('main')) && /no transfers yet/i.test(await p.innerText('main')), 'and listed under Family');
  await p.click('[data-act=edit-person]'); await p.fill('#pn', 'Dilip K'); await p.click('[data-x=pgroup][data-v=friends]'); await p.click('.sheet [data-x=psave]');
  await p.waitForFunction(() => /Friends/i.test(document.querySelector('main').innerText));
  eq(await p.evaluate(() => live('people').filter(x => !x.isMe).map(x => [x.name, x.group])), [['Dilip K', 'friends']], 'name and group can be changed');

  console.log('Using the person, and what stops a removal');
  await p.evaluate(() => { put('accounts', { id: 'bank', name: 'HDFC', type: 'bank', currency: 'INR', opening: 10000000, openingDate: '', createdAt: now() }); setViewCurrency('INR'); });
  await home(p); await p.click('.nav .fab'); await p.click('[data-x=type][data-v=transfer]'); await p.click('[data-x=tkind][data-v=person]'); await p.fill('#ea', '2500');
  await p.click('[data-x=pickperson]'); ok(/Dilip K/.test(await p.innerText('.layer .picker')), 'a person added here is offered in the transfer form');
  await p.click('.layer .picker .cur-row:has-text("Dilip K")'); await p.click('[data-x=save]'); await p.waitForSelector('#form', { state: 'detached' });
  await p.evaluate(() => { location.hash = 'people'; }); await p.waitForSelector('.prow');
  ok(/2,500/.test(await p.innerText('.prow')) && /1 transfer/.test(await p.innerText('.prow')), 'the screen shows what is held with them');
  await p.click('[data-act=edit-person]'); await p.click('[data-x=pdel]'); ok(/cannot be removed/.test(await p.innerText('#toast')), 'a person with a transfer cannot be removed');
  await p.click('.sheet [data-x=close]');
  await p.click('[data-act=add-person]'); await p.fill('#pn', 'Spare'); await p.click('.sheet [data-x=psave]'); await p.waitForFunction(() => /Spare/.test(document.querySelector('main').innerText));
  await p.click('.prow:has-text("Spare") [data-act=edit-person]'); await p.click('[data-x=pdel]'); await p.waitForFunction(() => !/Spare/.test(document.querySelector('main').innerText));
  ok(true, 'a person nobody uses can be removed');
  await p.click('.prow:has-text("Dilip K") .pmain'); await p.waitForSelector('.person-card'); ok(/2,500/.test(await p.innerText('.person-card')), 'tapping a person lists their transfers');

  console.log('Show older, and the credit limit');
  await p.evaluate(() => { for (let i = 0; i < 50; i++) { const M = me().id; put('entries', { id: 'old' + i, bookId: 'my-money', accountId: 'bank', type: 'expense', desc: 'old ' + i, amount: 1000 + i, paidBy: M, split: { [M]: 1000 + i }, method: 'equal', date: '2024-01-' + String(1 + (i % 28)).padStart(2, '0'), cat: '🧾', note: '', createdAt: now() + i }); } });
  await p.evaluate(() => { S.ui.with = null; S.ui.acc = null; S.ui.range = null; S.ui.limit = 40; location.hash = 'transactions'; render(); }); await p.waitForSelector('main .btn[data-act=older]');
  const n0 = await p.$$eval('main .tx', r => r.length); await p.click('main [data-act=older]');
  ok((await p.$$eval('main .tx', r => r.length)) > n0 && !(await p.$('.more-list')), 'Show older loads more transactions instead of opening the More menu');
  await p.evaluate(() => { location.hash = 'accounts'; }); await p.waitForSelector('[data-act=edit-account]'); await p.click('[data-act=edit-account] >> nth=0'); await p.click('[data-x=atype][data-v=card]');
  ok(await p.isVisible('#al'), 'a credit card has a Credit limit field');
  await p.fill('#ab', '2000'); await p.fill('#al', '10000'); await p.click('[data-x=asave]'); await p.waitForSelector('#aform', { state: 'detached' });
  ok(await p.evaluate(() => live('accounts').some(a => a.type === 'card' && a.limit === 1000000)), 'the limit is saved');
  ok(/available/.test(await p.innerText('main')), 'the account shows what is still available');

  console.log('Backup from Settings');
  const SG = (await dev({ width: 390, height: 844 })).p; await signIn(SG);
  await openSettings(SG, 'account'); await SG.click('[data-act=set-backup]');
  await SG.waitForFunction(() => /Backed up/.test(document.querySelector('#toast').innerText));
  ok(await SG.isVisible('[data-act=set-out]'), 'Backup keeps Settings open and finishes there');

  console.log('On a laptop');
  const L = (await dev({ width: 1280, height: 800 })).p;
  eq(await L.$$eval('.dock .nav-i', e => e.filter(x => x.offsetParent).map(x => x.querySelector('span').textContent)), ['Home', 'Transactions', 'Insights', 'Budget', 'Accounts', 'Assets', 'Liabilities', 'Subscriptions', 'Friends & family'], 'the rail lists every page directly');
  ok(await L.isVisible('.nav .nav-set') && /Settings/.test(await L.innerText('.nav .nav-set')), 'and Settings sits at the bottom of the rail');
  await L.click('.dock [data-v=people]'); await L.waitForSelector('.empty'); await L.waitForSelector('.dock [data-v=people].on'); ok(await L.evaluate(() => location.hash === '#people' && document.querySelector('.dock [data-v=people]').classList.contains('on')), 'and highlights the one you are on');
  await L.click('.dock [data-v=insights]'); await L.waitForFunction(() => location.hash === '#insights'); ok(true, 'Insights is one click away');

  console.log('Small screen');
  const S3 = (await dev({ width: 320, height: 640 })).p; await S3.click('.dock [data-act=more]'); await S3.waitForSelector('.more-list');
  eq(await S3.evaluate(layoutDetect), [], '320px: the menu fits');
  ok(devs.every(d => d.p.errors.length === 0), 'no JS errors ' + devs.flatMap(d => d.p.errors).join(' | '));
  await b.close(); srv.close();
  console.log(failures.length ? `\nFAIL: ${failures.length} check(s) failed, ${pass} passed` : `\nMORE PASS (${pass} checks)`);
  process.exitCode = failures.length ? 1 : 0;
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
