// A sheet closes on a tap of the dimmed area, once the tap is finished (not when the finger goes down), so nothing behind it is touched.
const { chromium } = require('playwright');
const assert = require('assert');
const { start } = require('./serve');
const { makeDrive, newDevice } = require('./harness');
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ✓', m); };

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [];
  const d = await newDevice(b, URL, makeDrive(), { width: 390, height: 800 }); devs.push(d); const p = d.p;
  await p.evaluate(() => { entrySheet(null, null, PERSONAL_ID); }); await p.waitForSelector('#form');
  await p.dispatchEvent('.overlay', 'pointerdown');
  ok(!!(await p.$('.overlay')), 'touching down on the dimmed area does not close the sheet yet');
  await p.mouse.click(5, 5); await p.waitForFunction(() => !document.querySelector('.overlay'));
  ok(true, 'the finished tap closes it');
  await p.evaluate(() => { entrySheet(null, null, PERSONAL_ID); }); await p.waitForSelector('#form');
  await p.evaluate(() => { document.querySelector('.sheet').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); document.querySelector('.overlay').dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  ok(!!(await p.$('.overlay')), 'a press inside the sheet that ends on the dimmed area does not close it');
  await p.evaluate(() => closeSheet());
  const hits = await p.evaluate(() => new Promise(res => { let n = 0; document.addEventListener('click', e => { if (e.target.closest('[data-act]')) n++; }); entrySheet(null, null, PERSONAL_ID); setTimeout(() => res(n), 10); }));
  await p.mouse.click(5, 5); await p.waitForTimeout(150);
  ok(await p.evaluate(() => !document.querySelector('.overlay')), 'closed again');
  ok(!(await p.evaluate(() => document.querySelector('.top .bell') && location.hash === '#notifications')), 'and nothing behind it was triggered');
  ok(devs.flatMap(x => x.p.errors).length === 0, 'no page errors');
  await b.close(); srv.close(); console.log(`\nPASS (${pass})`);
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
