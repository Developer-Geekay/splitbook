// App shell: bottom navigation, one Add button, PWA install prompt, and a layout sweep for overlaps.
const { chromium } = require('playwright');
const assert = require('assert');
const { start } = require('./serve');
const { openSettings, makeDrive, newDevice, signIn, layoutDetect, addDemoData, more, pick, attach, closeAttach } = require('./harness');
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ✓', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html';
  const b = await chromium.launch(), devs = [];
  const dev = async (o = {}) => { const d = await newDevice(b, URL, makeDrive(), o); devs.push(d); return d; };

  console.log('Navigation');
  const A = await dev(), p = A.p;
  eq(await p.$$eval('.nav-i span', e => e.filter(x => x.offsetParent).map(x => x.textContent)), ['Home', 'Transactions', 'Money', 'More'], 'four screens in the bottom bar');
  eq((await p.$$('.fab')).length, 1, 'one Add button');
  for (const [view, title] of [['transactions', 'Transactions'], ['accounts', 'Money'], ['insights', 'Insights'], ['home', 'SplitBook']]) {
    if (view === 'insights') { await p.click('.dock [data-act=more]'); await p.click('.more-list [data-x=insights]'); await p.waitForSelector('.nav .nav-m.on'); } else { await p.click(`.nav [data-v=${view}]`); await p.waitForSelector(`.nav [data-v=${view}].on`); }
    eq(await p.evaluate(() => [S.ui.view, document.querySelector('.top h1').textContent, document.querySelectorAll('[aria-current=page]').length]), [view, title, 1], `${title}: its title, and its tab highlighted`);
    ok(await p.isVisible('.top .bell') && !(await p.$('[data-act=back]')), `${title}: the bell at the top, no back button`);
  }
  ok(!(await p.$('.sec-row [data-v=transactions]')), 'with nothing recorded there is no “See all”');
  await p.evaluate(() => { const M = me().id; for (let i = 0; i < 7; i++) put('entries', { id: 'n' + i, bookId: 'my-money', type: 'expense', desc: 'Row ' + i, amount: 100 + i, paidBy: M, split: {}, method: 'equal', date: isoDay(Date.now() - i * 864e5), cat: '🧾', note: '', createdAt: now() + i }); });
  await p.waitForTimeout(100); await p.evaluate(() => render());
  eq(await p.locator('main .tx').count(), 5, 'Home shows the five latest');
  await p.click('.sec-row [data-v=transactions]'); await p.waitForSelector('.nav [data-v=transactions].on');
  eq(await p.locator('main .tx').count(), 7, '“See all” opens the full list');
  await p.goBack(); await p.waitForSelector('.nav [data-v=home].on'); ok(true, 'the phone’s back button returns to Home');
  await p.evaluate(() => { S.doc.books.sb = { id: 'sb', name: 'Flat', emoji: '🏠', currency: 'INR', memberIds: [me().id], createdAt: 1, updatedAt: now() }; touched(); });
  await p.click('.nav [data-v=accounts]'); await p.waitForSelector('.nav [data-v=accounts].on'); await p.click('.nav .fab');
  ok(await p.isVisible('.seg2 button:has-text("Income")'), 'Add on the Accounts screen records in My money'); await p.click('[data-x=close]');
  await p.reload(); await p.waitForSelector('.nav [data-v=accounts].on'); ok(true, 'a reload stays on the same screen');
  await p.evaluate(() => { location.hash = 'book/my-money'; }); await p.waitForSelector('.nav [data-v=transactions].on');
  eq(await p.evaluate(() => location.hash), '#transactions', 'an old My money link opens Transactions');
  await p.click('.nav [data-v=home]'); await p.waitForSelector('.bk'); await p.click('.bk:has-text("Flat")'); await p.waitForSelector('.hero.compact');
  ok(!(await p.$('.nav:not(.sub)')) && await p.isVisible('[data-act=back]'), 'a shared book has a back button and its own Add button');

  console.log('Shared books list');
  const L = (await dev()).p;
  ok(!(await L.$('[data-act=nav][data-v=books]')), 'with no books Home has neither the section nor its “See all”');
  await L.evaluate(() => { for (let i = 1; i <= 5; i++) S.doc.books['k' + i] = { id: 'k' + i, name: 'Book ' + i, emoji: '🏠', currency: 'INR', memberIds: [me().id], createdAt: i, updatedAt: i }; touched(); });
  await L.waitForSelector('.bk');
  eq(await L.$$eval('main .bk b', e => e.map(x => x.textContent)), ['Book 5', 'Book 4', 'Book 3'], 'Home shows the three latest');
  await L.click('[data-act=nav][data-v=books]'); await L.waitForSelector('.top h1:has-text("Shared books")');
  eq(await L.evaluate(() => [location.hash, document.querySelectorAll('main .bk').length, !!document.querySelector('.nav:not(.sub)'), !!document.querySelector('[data-act=back]')]), ['#books', 5, false, true], '“See all” lists every book, with a back button');
  await L.click('.bk:has-text("Book 1")'); await L.waitForSelector('.hero.compact'); await L.click('[data-act=back]'); await L.waitForSelector('.top h1:has-text("Shared books")'); ok(true, 'Back from a book returns to the list');
  await L.click('[data-act=back]'); await L.waitForSelector('.nav [data-v=home].on'); ok(true, 'and Back from the list returns to Home');
  await L.click('.bk:has-text("Book 5")'); await L.waitForSelector('.hero.compact'); await L.click('[data-act=back]'); await L.waitForSelector('.nav [data-v=home].on'); ok(true, 'a book opened from Home goes back to Home');
  await L.click('[data-act=nav][data-v=books]'); await L.waitForSelector('.top h1:has-text("Shared books")'); await L.click('[data-act=new-book]'); await L.fill('#bn', 'Book 6'); await L.click('[data-x=save]'); await L.waitForSelector('.hero.compact');
  await L.click('[data-act=back]'); await L.waitForSelector('.top h1:has-text("Shared books")'); eq(await L.locator('main .bk').count(), 6, 'a book created from the list appears in it');
  await L.reload(); await L.waitForSelector('.top h1:has-text("Shared books")'); ok(true, 'a reload stays on the list');
  await L.evaluate(() => { for (const b of live('books').filter(x => !x.personal)) del('books', b.id); }); await L.waitForFunction(() => !document.querySelector('main .bk'));
  ok(/No shared books yet/.test(await L.innerText('main')), 'an empty list says so');

  console.log('Pull to refresh');
  const drive = makeDrive(), R = await newDevice(b, URL, drive, { standalone: true, ctx: { hasTouch: true } }); devs.push(R);
  const q = R.p, cdp = await R.ctx.newCDPSession(q);
  /* a real finger: down at (x, y), moved by (dx, dy) in steps, then lifted */
  const swipe = async (dy, { dx = 0, x = 195, y = 180, hold = false, page = q, session = cdp } = {}) => {
    const send = (type, i) => session.send('Input.dispatchTouchEvent', { type, touchPoints: i === null ? [] : [{ x: x + dx * i / 8, y: y + dy * i / 8 }] });
    await send('touchStart', 0); for (let i = 1; i <= 8; i++) await send('touchMove', i); if (!hold) await send('touchEnd', null); await page.waitForTimeout(60);
  };
  const state = (page = q) => page.evaluate(() => { const el = document.querySelector('#ptr'); return el ? el.className : ''; });
  const settled = (page = q) => page.waitForFunction(() => !refreshing, null, { timeout: 8000 });
  const said = (page = q) => page.innerText('#toast');
  ok(await q.evaluate(() => document.documentElement.classList.contains('standalone') && getComputedStyle(document.documentElement).overscrollBehaviorY === 'contain'), 'the installed app turns off the browser’s own gesture');
  await swipe(80); eq([await state(), await q.evaluate(() => refreshing)], ['', false], 'a short pull springs back');
  await swipe(220, { hold: true }); eq(await state(), 'drag ready', 'a long pull shows it is ready');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await q.waitForSelector('#ptr.busy'); await settled();
  eq([await said(), await state()], ['Refreshed', ''], 'letting go refreshes and says so');
  await q.evaluate(() => { document.querySelector('#toast').textContent = ''; });
  await swipe(-120, { y: 500 }); await swipe(40, { dx: 220, x: 60 }); eq([await state(), await said()], ['', ''], 'scrolling up and swiping sideways do nothing');
  await q.evaluate(() => pushInfoSheet()); await swipe(260, { y: 300 }); eq([await state(), await said()], ['', ''], 'nothing happens over an open sheet'); await q.keyboard.press('Escape'); await q.evaluate(() => closeSheet());
  await q.evaluate(() => { const M = me().id; for (let i = 0; i < 30; i++) put('entries', { id: 'r' + i, bookId: 'my-money', type: 'expense', desc: 'Row ' + i, amount: 100, paidBy: M, split: {}, method: 'equal', date: isoDay(Date.now()), cat: '🧾', note: '', createdAt: i }); location.hash = 'transactions'; });
  await q.waitForSelector('.nav [data-v=transactions].on'); await q.evaluate(() => window.scrollTo({ top: 600, behavior: 'instant' }));
  await q.evaluate(() => { document.querySelector('#toast').textContent = ''; }); await swipe(260); eq(await said(), '', 'further down the page a pull only scrolls');
  await q.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' })); await q.waitForTimeout(300);
  await signIn(q); await q.waitForFunction(() => !syncing && !S.meta.dirty);
  const other = drive.byName('splitbook-data.json'), doc = JSON.parse(other.body.toString('utf8'));
  doc.entries.far = { id: 'far', bookId: 'my-money', type: 'expense', desc: 'From the other phone', amount: 4200, paidBy: Object.keys(doc.people)[0], split: {}, method: 'equal', date: await q.evaluate(() => isoDay(Date.now())), cat: '🧾', note: '', createdAt: Date.now(), updatedAt: Date.now() };
  other.body = Buffer.from(JSON.stringify(doc)); other.version++;
  await swipe(260); await settled(); await q.waitForSelector('main .tx:has-text("From the other phone")');
  eq(await said(), 'Synced ✓', 'signed in: a pull brings in changes from another device');
  await R.ctx.setOffline(true); await swipe(260); await settled(); ok(/Offline/.test(await said()), 'offline it says changes will sync later'); await R.ctx.setOffline(false);
  await q.evaluate(() => { S.meta.token = null; S.meta.tokenExp = 0; silentFailed = true; }); await swipe(260); await settled();
  ok(/tap to reconnect/.test(await said()), 'an expired sign-in is reported, without opening Google');

  const T2 = await dev({ ctx: { hasTouch: true } }), tab = await T2.ctx.newCDPSession(T2.p);
  await swipe(260, { page: T2.p, session: tab });
  eq(await T2.p.evaluate(() => [!!document.querySelector('#ptr'), document.documentElement.classList.contains('standalone')]), [false, false], 'in a browser tab the browser’s own gesture is left alone');

  console.log('No zooming');
  const Z = await dev({ ctx: { hasTouch: true, isMobile: true } }), z = await Z.ctx.newCDPSession(Z.p), scale = () => Z.p.evaluate(() => visualViewport.scale);
  await z.send('Input.synthesizePinchGesture', { x: 195, y: 400, scaleFactor: 2.5, gestureSourceType: 'touch' }); await Z.p.waitForTimeout(200);
  eq(await scale(), 1, 'pinching does not zoom');
  await z.send('Input.synthesizeTapGesture', { x: 195, y: 400, tapCount: 2, gestureSourceType: 'touch' }); await Z.p.waitForTimeout(400);
  eq(await scale(), 1, 'nor does a double tap');
  eq(await Z.p.evaluate(() => { const g = new Event('gesturestart', { bubbles: true, cancelable: true }); document.body.dispatchEvent(g); return [g.defaultPrevented, getComputedStyle(document.body).touchAction]; }), [true, 'pan-x pan-y'], 'iPhone pinch gestures are stopped and only scrolling is allowed');

  console.log('Automatic sync: no timer — only when you come back to the app on Home');
  const sd = makeDrive(), Y = (await newDevice(b, URL, sd)); devs.push(Y); const y = Y.p;
  await signIn(y); await y.waitForFunction(() => !syncing && !S.meta.dirty);
  const writes = () => sd.uploads, wait = ms => y.waitForTimeout(ms);
  const change = id => y.evaluate(id => put('people', { id, name: id, createdAt: 1 }), id);
  let n = writes(); await change('one'); await wait(4000); eq(writes() - n, 0, 'a change is not uploaded on a timer');
  await y.evaluate(() => { lastRun = 0; }); await wait(3500); eq(writes() - n, 0, 'not even once 30 seconds have passed: pulling down, or Sync now, does it');
  for (const [where, hash] of [['Transactions', 'transactions'], ['Money', 'accounts'], ['Insights', 'insights']]) {
    await y.evaluate(h => { location.hash = h; }, hash); await y.waitForFunction(h => S.ui.view === h, hash); await y.evaluate(() => { lastRun = 0; window.dispatchEvent(new Event('focus')); }); await wait(1500); eq(writes() - n, 0, `never from ${where}`);
  }
  await y.evaluate(() => { location.hash = ''; }); await y.waitForFunction(() => S.ui.view === 'home'); await y.evaluate(() => { entrySheet(null, null, 'my-money'); lastRun = 0; window.dispatchEvent(new Event('focus')); }); await wait(1500); eq(writes() - n, 0, 'nor while an entry is being typed');
  await y.evaluate(() => { closeSheet(); location.hash = 'settings'; route(); lastRun = 0; window.dispatchEvent(new Event('focus')); }); await wait(1500); eq(writes() - n, 0, 'nor with Settings open');
  await y.evaluate(() => { closeSheet(); location.hash = ''; route(); lastRun = 0; window.dispatchEvent(new Event('focus')); }); await y.waitForFunction(() => !S.meta.dirty && !syncing, null, { timeout: 8000 }); eq(writes() - n, 1, 'coming back to Home it goes up');
  n = writes(); await change('two'); await y.evaluate(() => { window.dispatchEvent(new Event('focus')); window.dispatchEvent(new Event('online')); }); await wait(1500); eq(writes() - n, 0, 'coming back again before 30 seconds are up does not sync again');
  await y.evaluate(() => { lastRun = now() - 31000; window.dispatchEvent(new Event('focus')); }); await y.waitForFunction(() => !S.meta.dirty, null, { timeout: 8000 }); ok(true, 'it does once they are');
  n = writes(); await y.evaluate(() => { location.hash = 'insights'; }); await change('three'); await openSettings(y, 'account'); await y.click('[data-act=set-sync]'); await y.waitForFunction(() => !S.meta.dirty && !syncing); eq(writes() - n, 1, '“Sync now” in Settings works from any screen');
  eq(await y.evaluate(() => [!!document.querySelector('#status'), document.querySelector('#syncnote')]), [false, null], 'no badge on any screen');

  console.log('Accent colour');
  const contrast = () => y.evaluate(() => {
    const cx = document.createElement('canvas').getContext('2d'), rgb = c => { cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const lum = c => rgb(c).map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
    const probe = document.body.appendChild(document.createElement('i')), val = n => { probe.style.color = `var(${n})`; return getComputedStyle(probe).color; };
    const out = { link: Math.min(ratio(val('--brand'), val('--bg')), ratio(val('--brand'), val('--card'))), onBrand: Math.min(ratio(val('--on-brand'), val('--brand')), ratio(val('--on-brand'), val('--brand2'))), brand: val('--brand') }; probe.remove(); return out;
  });
  await y.evaluate(() => { location.hash = ''; }); await openSettings(y, 'appearance');
  const offered = await y.$$eval('[data-act=set-accent]', e => e.map(x => x.dataset.v)); eq(offered, ['indigo', 'blue', 'teal', 'green', 'orange', 'pink', 'graphite'], 'seven colours to choose from');
  const seen = new Set(), weak = [];
  for (const scheme of ['light', 'dark']) {
    await y.emulateMedia({ colorScheme: scheme });
    for (const a of offered) { await y.click(`[data-act=set-accent][data-v=${a}]`); const c = await contrast(); seen.add(scheme + c.brand); if (c.link < 4.5 || c.onBrand < 4.5) weak.push(`${scheme}/${a} ${c.link.toFixed(2)}/${c.onBrand.toFixed(2)}`); }
  }
  eq(weak, [], 'every colour keeps text readable (4.5:1), light and dark');
  ok(seen.size >= 14, 'and each looks different');
  await y.emulateMedia({ colorScheme: 'light' }); await y.click('[data-act=set-accent][data-v=teal]'); eq(await y.evaluate(() => [document.documentElement.dataset.accent, S.meta.accent, document.querySelector('meta[name=theme-color]').content, document.querySelectorAll('[data-act=set-accent].on').length]), ['teal', 'teal', '#0f766e', 1], 'chosen at once, with the browser bar');
  await y.reload(); await y.waitForSelector('.nav'); eq(await y.evaluate(() => document.documentElement.dataset.accent), 'teal', 'and remembered');
  await openSettings(y, 'appearance'); await y.click('[data-act=set-accent][data-v=indigo]'); eq(await y.evaluate(() => document.documentElement.dataset.accent || null), null, 'indigo is the default');
  await y.evaluate(() => closeSheet());
  eq(await y.evaluate(() => { location.hash = ''; route(); return ['.hero', '.nav .fab'].map(s => { const v = getComputedStyle(document.querySelector(s)).boxShadow; return v === 'none' || /^[^,]*(([^)]*))?[^,]*inset$/.test(v); }); }), [true, true], 'no coloured drop shadow under the balance card or the Add button');

  console.log('Erase all data');
  const ed = makeDrive(), E1 = await newDevice(b, URL, ed); devs.push(E1); const x = E1.p;
  const fill = page => page.evaluate(async () => { put('entries', { id: 'keep', bookId: 'my-money', type: 'expense', desc: 'Keep me', amount: 100, paidBy: me().id, split: {}, method: 'equal', date: isoDay(Date.now()), cat: '🧾', note: '', createdAt: now() });
    await rcDB.put({ id: 'r1', blob: new Blob(['x']), name: 'r', type: 'image/jpeg', size: 1, up: 0, ts: now() }); localStorage.setItem('sb.viewcur', 'INR'); });
  const held = page => page.evaluate(async () => [live('entries').length, S.meta.wasSignedIn, !!(await rcDB.get('r1'))]);
  await fill(x); await signIn(x); await x.waitForFunction(() => !syncing && !S.meta.dirty); await x.evaluate(() => syncReceipts()); await x.waitForTimeout(300);
  ok(ed.files.size >= 2, 'data and a receipt are in Drive');
  const tab2 = await E1.ctx.newPage(); await tab2.goto(URL); await tab2.waitForSelector('.nav');
  await openSettings(x, 'common'); await x.click('[data-act=set-erase]');
  eq(await x.$$eval('#escope .pc', e => e.map(b => [b.textContent, b.classList.contains('on')])), [['This device and Google Drive', true], ['Only this device', false]], 'signed in: Drive too, or only this device');
  ok(/other devices first/.test(await x.innerText('#erase')), 'it warns about other devices');
  await x.click('#erase [data-x=go]'); await x.click('.dlg [data-x=no]'); eq((await held(x))[0], 1, 'cancelling erases nothing');
  await E1.ctx.setOffline(true); await x.click('#erase [data-x=go]'); ok(/offline/i.test(await x.innerText('#toast')), 'offline it will not claim to erase Drive'); await E1.ctx.setOffline(false);
  ed.failDelete = true; await x.click('#erase [data-x=go]'); await x.click('.dlg [data-x=ok]'); await x.waitForFunction(() => /Could not erase/.test(document.querySelector('#toast').textContent));
  eq([await held(x), await x.evaluate(() => erasing), ed.files.size >= 2], [[1, true, true], false, true], 'if Drive cannot be erased, nothing on the device is touched');
  ed.failDelete = false;
  await Promise.all([x.waitForEvent('load'), (async () => { await x.click('#erase [data-x=go]'); await x.click('.dlg [data-x=ok]'); })()]); await x.waitForSelector('.nav');
  eq([ed.files.size, await held(x), await x.evaluate(() => localStorage.getItem('sb.viewcur'))], [0, [0, false, false], null], 'Drive is empty; entries, receipts, sign-in and saved choices are gone');
  await tab2.waitForFunction(() => typeof S !== 'undefined' && live('entries').length === 0, null, { timeout: 8000 }); await x.waitForTimeout(4000);
  eq([ed.files.size, await x.evaluate(() => live('entries').length), await tab2.evaluate(() => live('entries').length)], [0, 0, 0], 'another open tab starts afresh and brings nothing back');
  await tab2.close();
  await fill(x); await signIn(x); await x.waitForFunction(() => !syncing && !S.meta.dirty); await x.evaluate(() => syncReceipts()); await x.waitForFunction(() => !rcSyncing); await x.waitForTimeout(300); const kept = ed.files.size;
  await openSettings(x, 'common'); await x.click('[data-act=set-erase]'); await x.click('#escope [data-v="false"]'); ok(/copy in Google Drive stays/.test(await x.innerText('#erase')), 'only this device: it says the Drive copy stays');
  await Promise.all([x.waitForEvent('load'), (async () => { await x.click('#erase [data-x=go]'); await x.click('.dlg [data-x=ok]'); })()]); await x.waitForSelector('.nav');
  eq([ed.files.size, (await held(x)).slice(0, 2)], [kept, [0, false]], 'the device is cleared and signed out; Drive is untouched');
  await signIn(x); await x.waitForFunction(() => live('entries').length === 1); ok(true, 'signing in again brings it back');
  const E2 = (await dev()).p; await openSettings(E2, 'common'); await E2.click('[data-act=set-erase]'); eq(await E2.locator('#escope').count(), 0, 'not signed in: just this device');

  console.log('About and privacy pages');
  const P = (await dev({ width: 320 })).p; await openSettings(P, 'common');
  eq(await P.$$eval('.foot a', e => e.map(a => [a.getAttribute('href'), a.target])), [['about.html', '_blank'], ['privacy.html', '_blank']], 'Settings links to both, without leaving the app');
  for (const scheme of ['light', 'dark']) for (const page of ['about.html', 'privacy.html']) {
    await P.emulateMedia({ colorScheme: scheme }); const res = await P.goto(URL.replace('index.html', page));
    ok(res.ok() && await P.evaluate(() => !!document.querySelector('h1') && getComputedStyle(document.querySelector('main a')).color !== 'rgb(0, 0, 238)'), `${page} (${scheme}) loads styled`);
    /* devices differ in font width: it must fit with a wide font as well as this machine's own */
    const spill = () => P.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const own = await spill(); await P.addStyleTag({ content: 'body{font-family:Verdana,"DejaVu Sans",sans-serif;letter-spacing:.06em}' });
    eq([own <= 1, await spill() <= 1], [true, true], `${page} (${scheme}) fits a narrow phone, wide fonts included`);
  }
  eq(await P.$$eval('a[href]', e => e.every(a => !a.getAttribute('href').startsWith('http://'))), true, 'only secure links');
  await P.goto(URL.replace('index.html', 'about.html')); eq(await P.$$eval('a[href="privacy.html"]', e => e.length > 0), true, 'the home page links to the privacy policy');

  console.log('Install prompt');
  const fire = pg => pg.evaluate(() => { window.__installCalls = 0; const ev = new Event('beforeinstallprompt', { cancelable: true }); ev.prompt = async () => { window.__installCalls++; }; ev.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(ev); });
  const I = await dev(); await fire(I.p);
  await I.p.waitForSelector('.layer.install', { timeout: 6000 }); ok(true, 'first visit: the install sheet appears by itself');
  const t = await I.p.innerText('.layer.install'); ok(/Install SplitBook/.test(t) && /Not now/.test(t), 'offers Install / Not now');
  await I.p.click('.layer.install [data-x=later]'); ok(!(await I.p.$('.layer.install')), '"Not now" dismisses it');
  eq(await I.p.evaluate(() => !!S.meta.installAsked), true, 'we remember we asked');
  await I.p.reload(); await fire(I.p); await I.p.waitForTimeout(3300); ok(!(await I.p.$('.layer.install')), 'not shown again on the next visit (asked once)');
  await openSettings(I.p, 'common'); ok(/Install app/.test(await I.p.innerText('.settings')) && !!(await I.p.$('[data-act=set-install]')), 'Settings still offers "Install app" while it is not installed');
  await I.p.click('[data-act=set-install]'); await I.p.waitForSelector('.layer.install'); await I.p.click('.layer.install [data-x=go]');
  await I.p.waitForFunction(() => window.__installCalls === 1); ok(true, 'Install triggers the browser\'s install prompt');
  await I.p.waitForFunction(() => S.meta.installed === true); await openSettings(I.p, 'common');
  ok(!(await I.p.$('[data-act=set-install]')), 'once installed the Settings row disappears');
  const J = await dev({ standalone: true }); await fire(J.p); await J.p.waitForTimeout(3300);
  ok(!(await J.p.$('.layer.install')), 'already running as an installed app: no popup'); await openSettings(J.p, 'common');
  ok(!(await J.p.$('[data-act=set-install]')), 'and no "Install app" row in Settings');
  const K = await dev({ ctx: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1', hasTouch: true, isMobile: true } });
  await K.p.waitForSelector('.layer.install', { timeout: 8000 }); const ik = await K.p.innerText('.layer.install');
  ok(/Share/.test(ik) && /Add to Home Screen/.test(ik) && !(await K.p.$('.layer.install [data-x=go]')), 'iPhone Safari: shows the Share → Add to Home Screen steps (no fake Install button)');
  await K.p.click('.layer.install [data-x=later]');
  const G = await dev(); await fire(G.p); await G.p.waitForSelector('.layer.install'); await G.p.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await G.p.waitForFunction(() => !document.querySelector('.layer.install')); ok(true, 'the "appinstalled" event closes the sheet');
  eq(await G.p.evaluate(() => S.meta.installed), true, 'and is remembered');

  console.log('Layout sweep (no overlaps, no sideways scrolling) at 320 / 360 / 390 / 430 px');
  const detect = layoutDetect;
  for (const w of [320, 360, 390, 430]) {
    const D = await dev({ width: w, locale: 'en-IN' }), pg = D.p, bad = {};
    await pg.addStyleTag({ content: '*{font-family:"DejaVu Sans",Verdana,sans-serif !important;letter-spacing:.015em}' });   /* worst-case wide font: CI runners render wider than a dev machine */ const chk = async n => { const r = await pg.evaluate(detect); if (r.length) bad[n] = r; };
    await addDemoData(pg); await pg.evaluate(() => { loadSampleData(); const R = 'smp-p-ravi'; S.doc.people[R].name = 'Bartholomew Montgomery-Smythe'; S.doc.people['smp-p-meera'].name = 'Alexandria Vandersloot'; touched(); });
    await pg.click('.fab'); await pg.waitForSelector('.sheet'); await pg.fill('#ea', '9876543.21'); await pg.fill('#ed', 'A very long description of what this expense was actually for'); await chk('personal expense');
    await pg.click('[data-x=type][data-v=income]'); await chk('personal income'); await (await more(pg), pg).click('[data-x=rep][data-v=monthly]'); await chk('income + repeat');
    await (await attach(pg), pg).setInputFiles('#rfile', { name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') }); await pg.waitForSelector('.rc-th'); await chk('with receipt'); await closeAttach(pg); await pg.click('[data-x=close]');
    await pg.evaluate(() => { location.hash = 'book/smp-b-goa'; }); await pg.waitForSelector('.hero.compact'); await pg.click('.fab'); await pg.fill('#ea', '9876543.21'); await chk('shared equal');
    await (await more(pg), pg).click('[data-x=custom]'); for (const m of ['exact', 'percent', 'shares']) { await pg.click(`[data-x=method][data-v=${m}]`); await chk('custom ' + m); } await (await more(pg), pg).click('[data-x=custom]');
    await pick(pg, 'pickcat', '💸'); await chk('loan'); await pg.click('[data-x=type][data-v=settle]'); await chk('payment'); await pg.click('[data-x=close]');
    await pg.click('[data-act=tab][data-tab=members]'); await pg.click('[data-act=edit-book]'); await chk('edit book'); await pg.click('[data-x=cur]'); await chk('currency picker'); await pg.keyboard.press('Escape'); await pg.click('[data-x=close]');
    await pg.click('[data-act=edit-book]'); await pg.click('[data-x=del]'); await chk('confirm dialog'); await pg.click('.dlg [data-x=no]'); await pg.click('[data-x=close]'); await pg.evaluate(() => { location.hash = ''; }); await pg.waitForSelector('.nav');
    await openSettings(pg, 'common'); if (await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) bad.settings = ['sideways scroll'];
    await pg.evaluate(() => installSheet(true)); await chk('install sheet'); await pg.keyboard.press('Escape');
    eq(bad, {}, `${w}px: every form, picker and dialog is clean`);
  }
  ok(devs.every(d => d.p.errors.length === 0), 'no JS errors anywhere');
  ok(devs.every(d => d.p.dialogs.length === 0), 'no native dialogs');
  console.log(`\nSHELL PASS (${pass} checks)`);
  await b.close(); srv.close();
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
