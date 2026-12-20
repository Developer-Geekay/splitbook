// One date picker for every date field: it replaces the device's own, keeps YYYY-MM-DD in the field, and stays on top of a sheet.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { makeDrive, newDevice } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), errors = [];
  const dev = async o => { const d = await newDevice(b, URL, makeDrive(), o); d.p.on('pageerror', e => errors.push(e.message)); return d; };
  const { p } = await dev({ width: 390, height: 844 });
  const open = async () => { await p.evaluate(() => { closeSheet(); entrySheet(); }); await p.waitForSelector('#edt'); };

  console.log('Opening it from a form');
  await open(); const today = await p.$eval('#edt', e => e.value);
  await p.click('#edt'); await p.waitForSelector('.dp');
  ok(await p.evaluate(() => !!document.querySelector('.sheet #edt') && !!document.querySelector('.layer .dp')), 'it opens over the form, which stays open under it');
  eq(await p.$eval('.dp .sh-head h2', e => e.textContent), 'Date', 'titled with the field it belongs to');
  ok(/\d{4}/.test(await p.innerText('.dp-lbl')), 'the month and year are shown: ' + (await p.innerText('.dp-lbl')));
  eq(await p.$eval('.dp-d.on', e => e.dataset.v), today, 'the field’s day is the selected one');
  ok((await p.$$eval('.dp-d.today', e => e.length)) === 1 && (await p.$$eval('.dp-d', e => e.length)) >= 28, 'today is marked, and every day of the month is there');

  console.log('Choosing a day');
  const [y, m] = today.split('-').map(Number), pick = `${y}-${String(m).padStart(2, '0')}-15`;
  await p.click(`.dp-d[data-v="${pick}"]`); ok(await p.evaluate(v => !!document.querySelector('.dp') && document.querySelector('.dp-d.on').dataset.v === v, pick), 'tapping a day selects it and the picker stays');
  await p.click('.dp [data-x=ok]'); await p.waitForFunction(() => !document.querySelector('.dp'));
  eq(await p.$eval('#edt', e => e.value), pick, 'Done sets the field and closes the picker');
  ok(await p.evaluate(() => !!document.querySelector('#edt')), 'the form is still open');

  console.log('Moving about');
  await p.click('#edt'); await p.waitForSelector('.dp');
  const before = await p.innerText('.dp-lbl'); await p.click('.dp [data-x=prev]'); ok((await p.innerText('.dp-lbl')) !== before, 'the arrows change the month');
  await p.click('.dp [data-x=next]'); await p.click('.dp [data-x=next]');
  const nm = new Date(y, m, 1), ym = `${nm.getFullYear()}-${String(nm.getMonth() + 1).padStart(2, '0')}`; eq((await p.$$eval('.dp-d', e => e[0].dataset.v)).slice(0, 7), ym, 'next goes to the following month');
  await p.click('.dp [data-x=mode]'); ok((await p.$$eval('.dp-pick button', e => e.length)) === 12, 'the heading opens the months'); eq(await p.innerText('.dp-lbl'), String(nm.getFullYear()), 'with the year on top');
  await p.click('.dp [data-x=mode]'); ok((await p.$$eval('.dp-pick button[data-x=y]', e => e.length)) === 12, 'and again the years');
  await p.click('.dp [data-x=next]'); await p.click('.dp-pick [data-x=y][data-v="2031"]'); await p.click('.dp-pick [data-x=m][data-v="2"]'); eq(await p.$$eval('.dp-d', e => e[0].dataset.v), '2031-03-01', 'a year, then a month, then the days');
  await p.click('.dp [data-x=day][data-v="2031-03-09"]'); await p.click('.dp [data-x=ok]'); eq(await p.$eval('#edt', e => e.value), '2031-03-09', 'any year can be reached');

  console.log('Today, Cancel, Escape, a tap outside');
  await p.click('#edt'); await p.click('.dp [data-x=today]'); await p.click('.dp [data-x=ok]'); await p.waitForFunction(() => !document.querySelector('.dp')); eq(await p.$eval('#edt', e => e.value), today, 'Today picks today');
  await p.click('#edt'); await p.click('.dp .sh-head [data-x=no]'); await p.waitForFunction(() => !document.querySelector('.dp')); eq(await p.$eval('#edt', e => e.value), today, 'Close leaves the field as it was');
  await p.click('#edt'); await p.waitForSelector('.dp'); await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('.dp')); ok(await p.evaluate(() => !!document.querySelector('.sheet #edt')), 'Escape closes only the picker');
  await p.click('#edt'); await p.waitForSelector('.dp'); await p.mouse.click(195, 20); await p.waitForTimeout(150); ok(await p.evaluate(() => !!document.querySelector('.dp')), 'a tap on the dim area leaves it open');
  await p.keyboard.press('Escape');

  console.log('Limits');
  await p.evaluate(() => { window.__r = null; pickDate({ value: '2026-06-15', min: '2026-06-10', max: '2026-06-20' }).then(v => { window.__r = v; }); });
  await p.waitForSelector('.dp'); eq(await p.$$eval('.dp-d:disabled', e => e.length), 9 + 10, 'days outside the range cannot be chosen (before the 10th and after the 20th)');
  await p.click('.dp-d[data-v="2026-06-12"]'); await p.click('.dp [data-x=ok]'); eq(await p.evaluate(() => window.__r), '2026-06-12', 'a day inside the range can');

  console.log('Keyboard');
  await open(); await p.focus('#edt'); await p.keyboard.press('Enter'); await p.waitForSelector('.dp');
  eq(await p.evaluate(() => document.activeElement.dataset.v), today, 'Enter opens it, with the day focused');
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter'); await p.click('.dp [data-x=ok]'); await p.waitForFunction(() => !document.querySelector('.dp'));
  const nx = new Date(today + 'T00:00'); nx.setDate(nx.getDate() + 1); eq(await p.$eval('#edt', e => e.value), `${nx.getFullYear()}-${String(nx.getMonth() + 1).padStart(2, '0')}-${String(nx.getDate()).padStart(2, '0')}`, 'the arrow keys move by a day');

  console.log('Other forms use it too');
  await p.evaluate(() => { closeSheet(); owingForm(null, 'lent'); }); await p.waitForSelector('#o-due'); await p.click('#o-due'); await p.waitForSelector('.dp'); await p.click('.dp-d:not(:disabled) >> nth=3'); await p.click('.dp [data-x=ok]'); await p.waitForFunction(() => !document.querySelector('.dp'));
  ok(/^\d{4}-\d{2}-\d{2}$/.test(await p.$eval('#o-due', e => e.value)), 'a due date');

  console.log('Looks');
  for (const [name, o] of [['small phone', { width: 320, height: 640 }], ['dark', { width: 390, height: 844, ctx: { colorScheme: 'dark' } }], ['laptop', { width: 1280, height: 800 }]]) {
    const d = await dev(o), q = d.p; await q.evaluate(() => entrySheet()); await q.waitForSelector('#edt'); await q.click('#edt'); await q.waitForSelector('.dp'); await q.waitForTimeout(500);
    const fit = await q.evaluate(() => { const r = document.querySelector('.dp').getBoundingClientRect(), bad = [];
      if (r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1 || r.top < -1) bad.push('the picker is off screen'); if (document.documentElement.scrollWidth > innerWidth) bad.push('the page scrolls sideways');
      const on = getComputedStyle(document.querySelector('.dp-d.on')); if (on.backgroundColor === 'rgba(0, 0, 0, 0)') bad.push('the chosen day is not filled'); return bad; });
    eq(fit, [], name + ': it fits, and the chosen day is filled');
  }
  { const d = await dev({ width: 390, height: 844 }); const q = d.p; await q.evaluate(() => { setLang('hi'); entrySheet(); }); await q.waitForSelector('#edt'); await q.click('#edt'); await q.waitForSelector('.dp');
    ok(/[^\x00-\x7F]/.test(await q.innerText('.dp-lbl')) && !/[०-९]/.test(await q.innerText('.dp-days')), 'in Hindi the month is in Hindi and the digits stay western'); }

  console.log('On a phone');
  { const d = await dev({ width: 390, height: 844, ctx: { hasTouch: true, isMobile: true } }); const q = d.p; await q.evaluate(() => entrySheet()); await q.waitForSelector('#edt');
    const seen = () => q.$eval('#edt', e => Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').get.call(e));
    eq(await q.$eval('#edt', e => [e.type, e.readOnly, /^\d{4}-\d{2}-\d{2}$/.test(e.value)]), ['text', true, true], 'the field is not a date field, so the phone’s own wheel cannot open, and its value is still YYYY-MM-DD');
    ok(!/^\d{4}-/.test(await seen()), 'it shows the day in words: ' + await seen());
    await q.tap('#edt'); await q.waitForSelector('.dp'); const day = (await q.$eval('.dp-d.on', e => e.dataset.v)).slice(0, 8) + '03';
    await q.tap(`.dp-d[data-v="${day}"]`); await q.tap('.dp [data-x=ok]'); await q.waitForFunction(() => !document.querySelector('.dp'));
    eq(await q.$eval('#edt', e => e.value), day, 'a tap picks it'); ok(/3 /.test(await seen()), 'and the box shows the new day');
    await q.fill('#ea', '50'); await q.fill('#ed', 'Uber'); await q.tap('#savebtn'); await q.waitForFunction(() => !document.querySelector('.overlay'));
    eq(await q.evaluate(() => live('entries').find(e => e.desc === 'Uber').date), day, 'and the entry is saved on that day'); }

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
  await b.close(); srv.close();
  console.log(failures.length ? '\nDATEPICKER FAIL\n' + failures.join('\n') : `\nDATEPICKER PASS (${pass} checks)`);
  process.exit(failures.length ? 1 : 0);
})();
