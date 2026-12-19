// Sheets and dialogs do not close when the dimmed area is tapped: they close with their own button or Escape, and the tap reaches nothing behind them.
const { chromium } = require('playwright');
const assert = require('assert');
const { start } = require('./serve');
const { makeDrive, newDevice } = require('./harness');
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ✓', m); };

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [];
  const d = await newDevice(b, URL, makeDrive(), { width: 390, height: 800 }); devs.push(d); const p = d.p;
  await p.evaluate(() => { entrySheet(null, null, PERSONAL_ID); }); await p.waitForSelector('#form');
  await p.mouse.click(5, 5); await p.waitForTimeout(150);
  ok(!!(await p.$('.overlay')), 'tapping the dimmed area does not close a sheet');
  ok(await p.evaluate(() => !!document.querySelector('.sheet.nudge')), 'the sheet nudges to show it is still there');
  await p.dispatchEvent('.overlay', 'pointerdown'); await p.mouse.click(5, 5); await p.waitForTimeout(100);
  ok(!!(await p.$('.overlay')), 'a touch and a tap do not either');
  ok(location_ok(await p.evaluate(() => location.hash)), 'and nothing behind it was triggered');
  await p.click('.overlay [data-x=close]'); ok(!(await p.$('.overlay')), 'its Close button closes it');
  await p.evaluate(() => { entrySheet(null, null, PERSONAL_ID); }); await p.waitForSelector('#form');
  await p.keyboard.press('Escape'); ok(!(await p.$('.overlay')), 'so does Escape');
  await p.evaluate(() => { window.__r = askConfirm({ title: 'Sure?', message: 'x' }); }); await p.waitForSelector('.dlg');
  await p.mouse.click(5, 5); await p.waitForTimeout(100); ok(!!(await p.$('.dlg')), 'a confirmation stays when the dimmed area is tapped');
  await p.click('.dlg [data-x=no]'); ok(!(await p.$('.dlg')) && (await p.evaluate(() => window.__r)) === false, 'Cancel answers no');
  ok(devs.flatMap(x => x.p.errors).length === 0, 'no page errors');
  await b.close(); srv.close(); console.log(`\nPASS (${pass})`);
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
function location_ok(h) { return !/notifications/.test(h); }
