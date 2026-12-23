// Laptop layout: left rail, two-column pages, centred dialogs, the N key, the launch splash — and that phones are unchanged.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { makeDrive, newDevice, layoutDetect } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const seed = () => {
  const M = me().id;
  put('accounts', { id: 'bank', name: 'City bank', type: 'bank', currency: 'INR', opening: 5000000, openingDate: '', createdAt: now() });
  for (let i = 0; i < 6; i++) put('entries', { id: 'e' + i, bookId: 'my-money', accountId: 'bank', type: 'expense', desc: 'Item ' + i, amount: 10000 * (i + 1), paidBy: M, split: { [M]: 10000 * (i + 1) }, method: 'equal', date: isoDay(Date.now() - i * 864e5), cat: '🍽️', note: '', createdAt: now() - i });
  put('people', { id: 'ravi', name: 'Ravi', createdAt: 1 }); put('books', { id: 'trip', name: 'Goa trip', emoji: '🏖️', currency: 'INR', memberIds: [M, 'ravi'], createdAt: now() });
  put('subs', { id: 'sv', name: 'Streaming', currency: 'INR', amount: 64900, unit: 'month', every: 1, next: isoDay(Date.now() + 5 * 864e5), remind: 3, accountId: 'bank', match: '', note: '', closedOn: '', history: [], createdAt: now() });
};
const views = ['', 'transactions', 'accounts', 'insights', 'books', 'book/trip', 'subscriptions'];
(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [];
  for (const [w, h] of [[1280, 800], [1024, 768], [900, 700]]) {
    const d = await newDevice(b, URL, makeDrive(), { width: w, height: h }); devs.push(d); const p = d.p; await p.evaluate(seed);
    const over = [];
    for (const v of views) {
      await p.evaluate(x => { location.hash = x; }, v); await p.waitForTimeout(150);
      const sw = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (sw > 0) over.push(`${v || 'home'} +${sw}px`);
    }
    ok(!over.length, `${w}px: no sideways scrolling on any page ${over.join(', ')}`);
    await p.evaluate(() => { location.hash = ''; }); await p.waitForTimeout(150);
    const rail = await p.evaluate(() => {
      const n = document.querySelector('.nav:not(.sub)').getBoundingClientRect(), i = [...document.querySelectorAll('.nav-i')].filter(e => e.offsetParent).map(e => e.getBoundingClientRect().top);
      return { left: Math.round(n.left), w: Math.round(n.width), full: n.height >= innerHeight - 1, stacked: i.every((t, k) => !k || t > i[k - 1]), brand: getComputedStyle(document.querySelector('.nav-brand')).display !== 'none' };
    });
    ok(rail.left === 0 && rail.w > 150 && rail.w < 300 && rail.full && rail.stacked && rail.brand, `${w}px: navigation is a left rail with the brand and stacked items ${JSON.stringify(rail)}`);
    await p.evaluate(() => { location.hash = 'insights'; }); await p.waitForTimeout(400);
    const cols = await p.evaluate(() => [...document.querySelectorAll('.flow > .blk')].map(e => Math.round(e.getBoundingClientRect().left)));
    ok(new Set(cols).size === 2, `${w}px: Insights blocks flow into two columns ${JSON.stringify(cols)}`);
    await p.evaluate(() => { location.hash = 'transactions'; }); await p.waitForTimeout(200);
    ok(await p.isVisible('.summary'), `${w}px: Transactions shows its summary panel`);
    await p.evaluate(() => { location.hash = ''; }); await p.waitForTimeout(150); await p.keyboard.press('n'); await p.waitForSelector('.overlay .sheet');
    const sh = await p.evaluate(() => { const r = document.querySelector('.overlay .sheet').getBoundingClientRect(); return { mid: Math.abs(r.left + r.width / 2 - innerWidth / 2) < 140, inside: r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth, floating: r.bottom < innerHeight - 4 }; });
    const bad = await p.evaluate(layoutDetect);
    ok(sh.inside && sh.mid && sh.floating && !bad.length, `${w}px: Add opens as a centred dialog that fits ${JSON.stringify(sh)} ${bad.join("; ")}`);
  }
  // phone: nothing of the desktop chrome shows
  const ph = await newDevice(b, URL, makeDrive(), { width: 390, height: 800 }); devs.push(ph); await ph.p.evaluate(seed);
  const pr = await ph.p.evaluate(() => {
    const d = document.querySelector('.nav:not(.sub) .dock').getBoundingClientRect(), shown = s => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; };
    return { bottom: d.bottom > innerHeight - 40, brand: shown('.nav-brand'), kbd: shown('.nav kbd') };
  });
  ok(pr.bottom && !pr.brand && !pr.kbd, `390px: the bottom bar is unchanged ${JSON.stringify(pr)}`);
  await ph.p.evaluate(() => { location.hash = 'book/trip'; }); await ph.p.waitForTimeout(200);
  ok(!(await ph.p.isVisible('.nav.sub')), '390px: a book page has no rail');
  await ph.p.evaluate(() => { location.hash = 'transactions'; }); await ph.p.waitForTimeout(200);
  ok(!(await ph.p.isVisible('.summary')), '390px: no summary panel');
  // N must not fire while typing
  const t = devs[0].p; await t.keyboard.press('Escape'); await t.evaluate(() => { document.querySelectorAll('.overlay').forEach(o => o.remove()); location.hash = ''; }); await t.waitForTimeout(150);
  await t.evaluate(() => { const i = document.createElement('input'); i.id = 'tmp'; document.body.appendChild(i); i.focus(); }); await t.keyboard.press('n'); await t.waitForTimeout(150);
  ok(!(await t.$('.overlay')), 'typing the letter n in a field does not open Add');
  // splash: part of the page itself, gone once the app is drawn
  const sp = await newDevice(b, URL, makeDrive(), { width: 1280, height: 800 }); devs.push(sp); await sp.p.waitForTimeout(600);
  ok(!(await sp.p.$('#splash')), 'the launch splash is removed once the first screen is drawn');
  ok(/id="splash"/.test(await (await fetch(URL)).text()), 'the splash is in index.html, so it shows before any script runs');
  ok(devs.every(d => d.p.errors.length === 0), 'no JS errors ' + devs.flatMap(d => d.p.errors).join(' | '));
  await b.close(); srv.close();
  console.log(failures.length ? `\nFAIL: ${failures.length} check(s) failed, ${pass} passed` : `\nDESKTOP PASS (${pass} checks)`);
  process.exitCode = failures.length ? 1 : 0;
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
