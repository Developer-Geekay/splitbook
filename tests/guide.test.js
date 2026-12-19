// The Guide: a menu entry that opens a list of topics, and a topic with numbered steps and pictures.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { makeDrive, newDevice, addIndicFonts } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

/* the page itself (layoutDetect looks at sheets): nothing wider than the screen, nothing cut off or on top of something else */
const pageFits = () => { const w = innerWidth, bad = [];
  if (document.documentElement.scrollWidth > w) bad.push('the page scrolls sideways');
  for (const e of document.querySelectorAll('.guide *')) { const r = e.getBoundingClientRect(); if (r.width && (r.right > w + 1 || r.left < -1)) bad.push('outside the screen: ' + e.className); }
  for (const e of document.querySelectorAll('.guide .ir b, .guide .ir small, .gsteps li span, .guide .gl')) if (e.scrollWidth > e.clientWidth + 1) bad.push('cut off: ' + e.textContent.slice(0, 30));
  return bad; };

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), errors = [];
  const dev = async o => { const d = await newDevice(b, URL, makeDrive(), o); d.p.on('pageerror', e => errors.push(e.message)); return d; };
  const { p } = await dev({ width: 390, height: 844 });

  console.log('The entry in the More menu');
  await p.click('.dock [data-act=more]'); await p.waitForSelector('.more-list');
  ok(await p.$$eval('.more-list .cur-row b', e => e.map(x => x.textContent)).then(r => r.includes('Guide')), 'the More menu has a Guide row');
  eq(await p.$$eval('.more-list .cur-row', e => e.map(x => x.dataset.x).slice(-2)), ['guide', 'settings'], 'it sits just before Settings');
  await p.click('.more-list [data-x=guide]'); await p.waitForSelector('.guide .gcard');
  ok(await p.evaluate(() => location.hash === '#guide' && document.querySelector('.dock .nav-m').classList.contains('on')), 'Guide opens, and More stays highlighted');

  console.log('The list of topics');
  eq(await p.$eval('.top h1', e => e.textContent), 'Guide', 'the page is called Guide');
  eq(await p.$$eval('.guide .gl', e => e.map(x => x.textContent)), ['Getting started', 'Your accounts', 'With other people', 'Beyond spending', 'Your data'], 'five groups, in the order of a first-time journey');
  const ids = await p.$$eval('.guide [data-act=open-guide]', e => e.map(x => x.dataset.v));
  eq(ids, ['start', 'entries', 'categories', 'accounts', 'transfers', 'people', 'shared', 'lending', 'borrowing', 'assets', 'subscriptions', 'insights', 'backup', 'files', 'settings'], 'fifteen topics');
  ok(await p.$$eval('.guide .ir', e => e.every(x => x.querySelector('.tile svg') && x.querySelector('b').textContent.trim() && x.querySelector('small').textContent.trim())), 'each has an icon, a title and a one-line goal');
  ok(!(await p.$('.gshots')) && !(await p.$('.gsteps')), 'no steps or pictures are loaded until a topic is opened');
  eq(await p.evaluate(pageFits), [], 'the list fits a 390px phone');

  console.log('A topic');
  await p.click('[data-act=open-guide][data-v=lending]'); await p.waitForSelector('.gsteps');
  ok(await p.evaluate(() => location.hash === '#guide/lending'), 'its address is #guide/lending');
  eq(await p.$eval('.top h1', e => e.textContent), 'Lend money and track it', 'the title is the topic');
  const steps = await p.$$eval('.gsteps li', e => e.map(x => x.textContent.trim()));
  ok(steps.length >= 3 && steps.length <= 6 && /Record repayment/.test(steps.join(' ')) && /Forgive the rest/.test(steps.join(' ')), 'three to six numbered steps that use the words on the screens: ' + steps.length);
  await p.waitForFunction(() => [...document.querySelectorAll('.gshots img')].every(i => i.complete && i.naturalWidth > 0));
  eq(await p.$$eval('.gshots img', e => e.length), 2, 'the screenshots are shown and loaded');
  eq(await p.evaluate(pageFits), [], 'the topic fits a 390px phone');
  await p.click('.gnext [data-act=open-guide]'); await p.waitForFunction(() => /^Loans/.test(document.querySelector('.top h1').textContent));
  ok(await p.evaluate(() => location.hash === '#guide/borrowing') && /Loans/.test(await p.innerText('.top h1')), 'Next goes on to the next topic of the journey');
  await p.click('.top [data-act=back]'); await p.waitForFunction(() => location.hash === '#guide' && !document.querySelector('.gsteps'));
  ok(await p.evaluate(() => location.hash === '#guide') && !!(await p.$('[data-act=open-guide][data-v=start]')), 'Back returns to the list, not Home');
  await p.evaluate(() => { location.hash = 'guide/nothing'; }); await p.waitForFunction(() => !document.querySelector('.gsteps') && document.querySelector('.guide .gcard'));
  ok(!!(await p.$('[data-act=open-guide][data-v=start]')), 'an unknown topic shows the list');
  await p.goto(URL + '#guide/accounts'); await p.waitForSelector('.gsteps');
  eq(await p.$eval('.top h1', e => e.textContent), 'Accounts and balances', 'a topic can be opened straight from its address');

  console.log('Every topic');
  const all = await p.evaluate(() => GUIDE().map(t => ({ id: t.id, n: t.steps.length, shots: t.shots, title: t.title })));
  ok(all.every(t => t.n >= 3 && t.n <= 6), 'each topic has three to six steps');
  const files = [...new Set(all.flatMap(t => t.shots))], sizes = await p.evaluate(async f => Promise.all(f.map(async n => { const r = await fetch('guide/' + n + '.webp'); return [n, r.ok, r.headers.get('content-type'), (await r.arrayBuffer()).byteLength]; })), files);
  ok(sizes.every(s => s[1] && /webp/.test(s[2]) && s[3] > 1000), `every screenshot a topic names exists (${files.length} files)`);
  const total = sizes.reduce((s, x) => s + x[3], 0);
  ok(total < 1.5 * 1024 * 1024, `and together they are small: ${Math.round(total / 1024)} KB`);
  ok(all.every(t => t.shots.length >= 1), 'each topic has at least one picture');
  for (const t of all) { await p.evaluate(h => { location.hash = h; }, 'guide/' + t.id); await p.waitForFunction(x => document.querySelector('.gsteps') && document.querySelector('.top h1').textContent === x, t.title); eq(await p.evaluate(pageFits), [], `${t.id}: nothing overflows at 390px`); }
  ok(errors.length === 0, 'no page errors so far ' + errors.join(' | '));

  console.log('A picture that cannot load is left out');
  { const d = await dev({ width: 390, height: 844 }); await d.p.context().route('**/guide/*.webp', r => r.abort());
    await d.p.evaluate(() => { location.hash = 'guide/start'; }); await d.p.waitForSelector('.gsteps'); await d.p.waitForTimeout(600);
    eq(await d.p.$$eval('.gshots figure', e => e.length), 0, 'offline the pictures are dropped, and the steps stay'); ok(await d.p.$$eval('.gsteps li', e => e.length) >= 3, 'the steps are still there'); }

  console.log('Dark theme');
  await p.evaluate(() => { setTheme('dark'); location.hash = 'guide/shared'; }); await p.waitForSelector('.gsteps');
  eq(await p.evaluate(() => document.documentElement.dataset.theme), 'dark', 'dark theme is on');
  ok(await p.evaluate(() => { const c = getComputedStyle(document.querySelector('.gsteps')).backgroundColor, t = getComputedStyle(document.querySelector('.gsteps li span')).color, n = x => x.match(/\d+/g).slice(0, 3).map(Number).reduce((a, v) => a + v, 0); return n(t) > n(c) + 300; }), 'the steps are light text on a dark card');
  eq(await p.evaluate(pageFits), [], 'the topic fits in dark theme');
  await p.evaluate(() => { location.hash = 'guide'; }); await p.waitForFunction(() => !document.querySelector('.gsteps') && document.querySelector('.guide .gcard')); eq(await p.evaluate(pageFits), [], 'and so does the list');
  await p.evaluate(() => setTheme('system'));

  console.log('A language');
  await addIndicFonts(p); await p.evaluate(() => { setLang('hi'); }); await p.waitForTimeout(200);
  ok(/[ऀ-ॿ]/.test(await p.innerText('.top h1')) && /[ऀ-ॿ]/.test(await p.innerText('.guide .ir small')), 'the list is in Hindi');
  await p.click('[data-act=open-guide][data-v=lending]'); await p.waitForSelector('.gsteps');
  ok(/[ऀ-ॿ]/.test(await p.innerText('.gsteps')) && !/[A-Za-z]{4,}/.test((await p.innerText('.gsteps')).replace(/SplitBook|Google|Drive|EMI|SIP/g, '')), 'the steps are in Hindi, with no English left over');
  eq(await p.evaluate(pageFits), [], 'Hindi fits a 390px phone'); await p.evaluate(() => setLang('en'));

  console.log('A small phone');
  await p.setViewportSize({ width: 320, height: 640 }); await p.evaluate(() => { location.hash = 'guide'; }); await p.waitForFunction(() => !document.querySelector('.gsteps') && document.querySelector('.guide .gcard'));
  eq(await p.evaluate(pageFits), [], '320px: the list fits'); await p.evaluate(() => { location.hash = 'guide/backup'; }); await p.waitForSelector('.gsteps'); eq(await p.evaluate(pageFits), [], '320px: a topic fits');

  console.log('On a laptop');
  const L = (await dev({ width: 1280, height: 800 })).p;
  ok(await L.isVisible('.nav .nav-guide') && /Guide/.test(await L.innerText('.nav .nav-guide')), 'the sidebar has Guide');
  const [g, s] = await L.evaluate(() => [...document.querySelectorAll('.nav .nav-guide, .nav .nav-set')].map(e => Math.round(e.getBoundingClientRect().top)));
  ok(g < s, 'it sits just above Settings');
  await L.click('.nav .nav-guide'); await L.waitForSelector('.guide .gcard');
  ok(await L.evaluate(() => location.hash === '#guide' && document.querySelector('.nav-guide').classList.contains('on') && !document.querySelector('.dock .nav-i.on:not(.nav-m)')), 'it opens the Guide and is highlighted');
  ok(!(await L.isVisible('.dock .nav-m')), 'there is no More button here');
  await L.click('[data-act=open-guide][data-v=insights]'); await L.waitForSelector('.gshots img');
  await L.waitForFunction(() => [...document.querySelectorAll('.gshots img')].every(i => i.complete && i.naturalWidth > 0));
  eq(await L.evaluate(pageFits), [], 'a topic fits a laptop screen');
  eq(await L.evaluate(() => { const r = document.querySelector('.gshots img').getBoundingClientRect(); return r.width <= 300; }), true, 'screenshots stay phone-sized');

  ok(errors.length === 0, 'no page errors at all ' + errors.join(' | '));
  console.log(failures.length ? '\nGUIDE FAIL\n' + failures.join('\n') : `\nGUIDE PASS (${pass} checks)`);
  await b.close(); srv.close();
  process.exit(failures.length ? 1 : 0);
})();
